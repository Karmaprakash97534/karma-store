"use strict";

const express = require("express");
const mongoose = require("mongoose");
const PaymentAttempt = require("../models/PaymentAttempt");
const Order = require("../models/Order");
const Product = require("../models/Product");
const { buildRestockOperations } = require("../utils/orderStock");
const { verifyWebhookSignature } = require("../utils/razorpaySecurity");
const { applyPaymentEvent, getCaptureAttemptStatus } = require("../utils/paymentState");

const router = express.Router();
const SUPPORTED_EVENTS = new Set([
  "payment.authorized",
  "payment.captured",
  "payment.failed",
]);

router.post("/", async (req, res) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const signature = req.get("x-razorpay-signature");
  if (!secret || !Buffer.isBuffer(req.body) ||
      !verifyWebhookSignature({ rawBody: req.body, signature, webhookSecret: secret })) {
    return res.status(400).json({ success: false, message: "Invalid webhook signature." });
  }

  let payload;
  try {
    payload = JSON.parse(req.body.toString("utf8"));
  } catch {
    return res.status(400).json({ success: false, message: "Invalid webhook payload." });
  }

  const eventId = req.get("x-razorpay-event-id") || payload?.id;
  if (typeof eventId !== "string" || !eventId.trim() || eventId.length > 128 ||
      typeof payload?.event !== "string") {
    return res.status(400).json({ success: false, message: "Webhook event metadata is invalid." });
  }

  // Acknowledge event types outside this payment-state slice. Refund accounting
  // needs cumulative partial-refund tracking and is deliberately handled separately.
  if (!SUPPORTED_EVENTS.has(payload.event)) {
    return res.status(200).json({ success: true, received: true, ignored: true });
  }

  const entity = payload?.payload?.payment?.entity;
  if (!entity || typeof entity.id !== "string" || typeof entity.order_id !== "string") {
    return res.status(400).json({ success: false, message: "Webhook payment entity is missing." });
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const attempt = await PaymentAttempt.findOne({
        razorpayOrderId: entity.order_id,
        provider: "razorpay",
      }).session(session);
      if (!attempt) {
        const error = new Error("Payment attempt not found.");
        error.statusCode = 404;
        throw error;
      }

      if (attempt.webhookEventIds.includes(eventId.trim())) return;

      // Validate the provider amount/currency before any capture is recorded.
      if (entity.amount !== attempt.amountPaise || entity.currency !== attempt.currency) {
        const error = new Error("Webhook amount or currency does not match the payment attempt.");
        error.statusCode = 409;
        throw error;
      }

      // A second successful charge for the same Razorpay order is a potential
      // double charge. Persist it once for review; never change order/payment state.
      if (payload.event === "payment.captured" && attempt.razorpayPaymentId &&
          attempt.razorpayPaymentId !== entity.id) {
        const capture = {
          providerPaymentId: entity.id,
          amountPaise: entity.amount,
          currency: entity.currency,
          detectedAt: new Date(),
        };
        const recorded = await PaymentAttempt.updateOne(
          {
            _id: attempt._id,
            webhookEventIds: { $ne: eventId.trim() },
            "extraCaptures.providerPaymentId": { $ne: entity.id },
          },
          {
            $push: { extraCaptures: capture },
            $addToSet: { webhookEventIds: eventId.trim() },
          },
          { session, runValidators: true }
        );

        if (!recorded.modifiedCount) {
          // A concurrent/replayed event may already have inserted this capture.
          const existingCapture = await PaymentAttempt.exists({
            _id: attempt._id,
            "extraCaptures.providerPaymentId": entity.id,
          }).session(session);
          const alreadyProcessed = await PaymentAttempt.exists({
            _id: attempt._id,
            webhookEventIds: eventId.trim(),
          }).session(session);
          if (!existingCapture && !alreadyProcessed) {
            const error = new Error("Extra capture changed concurrently; retry webhook.");
            error.statusCode = 409;
            throw error;
          }
          if (existingCapture && !alreadyProcessed) {
            await PaymentAttempt.updateOne(
              { _id: attempt._id, "extraCaptures.providerPaymentId": entity.id },
              { $addToSet: { webhookEventIds: eventId.trim() } },
              { session }
            );
          }
        }
        console.warn("Additional Razorpay capture requires manual review:", String(attempt._id), entity.id);
        return;
      }

      if (attempt.razorpayPaymentId && attempt.razorpayPaymentId !== entity.id) {
        const error = new Error("Webhook payment ID does not match the verified checkout payment.");
        error.statusCode = 409;
        throw error;
      }

      const order = await Order.findById(attempt.orderId).session(session);
      if (!order) {
        const error = new Error("Order linked to payment attempt was not found.");
        error.statusCode = 404;
        throw error;
      }

      // A capture after expiry or cancellation is real money, but the order
      // must not be fulfilled from an expired/cancelled checkout attempt.
      const captureAttemptStatus = payload.event === "payment.captured"
        ? getCaptureAttemptStatus({
            status: attempt.status,
            expiresAt: attempt.expiresAt,
            orderStatus: order.status,
          })
        : attempt.status;
      const transitionAttempt = captureAttemptStatus === attempt.status
        ? attempt
        : { ...attempt.toObject(), status: captureAttemptStatus };
      const transition = applyPaymentEvent(transitionAttempt, { id: eventId.trim(), event: payload.event });
      // Unknown or stale events are acknowledged without changing payment state.
      if (transition.ignored || transition.conflict || !transition.accepted) return;

      const update = {
        status: transition.status,
        webhookEventIds: transition.webhookEventIds,
      };
      if (entity.id.startsWith("pay_")) update.razorpayPaymentId = entity.id;
      if (transition.status === "AUTHORIZED") update.verifiedAt = new Date();
      if (transition.status === "CAPTURED") update.capturedAt = new Date();
      if (transition.reconciliationRequired) {
        update.capturedAt = new Date();
        update.reconciliation = {
          status: "REQUIRED",
          reason: "CAPTURE_AFTER_TERMINAL_ATTEMPT",
          providerPaymentId: entity.id,
          detectedAt: new Date(),
        };
      }
      if (transition.status === "FAILED" && typeof entity.error_code === "string") {
        update.failureCode = entity.error_code.slice(0, 80);
      }

      const saved = await PaymentAttempt.findOneAndUpdate(
        { _id: attempt._id, status: attempt.status, webhookEventIds: { $ne: eventId.trim() } },
        { $set: update },
        { new: true, session, runValidators: true }
      );
      if (!saved) {
        const error = new Error("Payment attempt changed concurrently; retry webhook.");
        error.statusCode = 409;
        throw error;
      }

      if (transition.status === "CAPTURED") {
        // Only an order that is still awaiting payment can become fulfillable.
        const paidOrder = await Order.findOneAndUpdate(
          { _id: attempt.orderId, status: "Pending", paymentStatus: "PENDING" },
          { $set: { paymentStatus: "PAID", status: "Confirmed" } },
          { new: true, session }
        );
        if (!paidOrder) {
          const error = new Error("Captured payment is not attached to a pending order; reconciliation is required.");
          error.statusCode = 409;
          throw error;
        }
      } else if (transition.status === "FAILED") {
        // Failed checkout attempts release their stock exactly once. The order
        // state guard prevents duplicate events or concurrent cancellation from
        // restoring the same inventory twice.
        const failedOrder = await Order.findOneAndUpdate(
          { _id: attempt.orderId, status: "Pending", paymentStatus: "PENDING" },
          { $set: { paymentStatus: "FAILED", status: "Cancelled" } },
          { new: true, session }
        );
        if (failedOrder) {
          const operations = buildRestockOperations(failedOrder.items);
          if (operations.length) await Product.bulkWrite(operations, { ordered: true, session });
        } else if (order.paymentStatus === "PENDING" && order.status !== "Cancelled") {
          await Order.updateOne(
            { _id: attempt.orderId, paymentStatus: "PENDING" },
            { $set: { paymentStatus: "FAILED" } },
            { session }
          );
        }
      } else if (transition.reconciliationRequired) {
        // Captured funds cannot be fulfilled after expiry, failure or cancellation.
        await Order.updateOne(
          { _id: attempt.orderId },
          { $set: { paymentStatus: "REFUND_PENDING" } },
          { session }
        );
      }
    });
    return res.status(200).json({ success: true, received: true });
  } catch (error) {
    const status = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    if (status >= 500) console.error("Razorpay webhook processing failed:", error.message);
    return res.status(status).json({
      success: false,
      message: status >= 500 ? "Webhook processing failed; provider may retry." : error.message,
    });
  } finally {
    await session.endSession();
  }
});

module.exports = router;
