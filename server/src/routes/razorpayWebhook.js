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
const PAYMENT_EVENTS = new Set(["payment.authorized", "payment.captured", "payment.failed"]);
const REFUND_EVENTS = new Set(["refund.created", "refund.processed", "refund.failed"]);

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

  if (!PAYMENT_EVENTS.has(payload.event) && !REFUND_EVENTS.has(payload.event)) {
    return res.status(200).json({ success: true, received: true, ignored: true });
  }

  const isRefundEvent = REFUND_EVENTS.has(payload.event);
  const entity = isRefundEvent
    ? payload?.payload?.refund?.entity
    : payload?.payload?.payment?.entity;
  if (!entity || typeof entity.id !== "string") {
    return res.status(400).json({ success: false, message: isRefundEvent
      ? "Webhook refund entity is missing."
      : "Webhook payment entity is missing." });
  }
  if (isRefundEvent && (typeof entity.payment_id !== "string" ||
      !Number.isSafeInteger(entity.amount) || entity.amount < 1 ||
      entity.currency !== "INR")) {
    return res.status(400).json({ success: false, message: "Webhook refund details are invalid." });
  }
  if (!isRefundEvent && typeof entity.order_id !== "string") {
    return res.status(400).json({ success: false, message: "Webhook payment entity is missing." });
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const attempt = await PaymentAttempt.findOne(isRefundEvent
        ? { razorpayPaymentId: entity.payment_id, provider: "razorpay" }
        : { razorpayOrderId: entity.order_id, provider: "razorpay" }
      ).session(session);
      if (!attempt) {
        const error = new Error("Payment attempt not found.");
        error.statusCode = 404;
        throw error;
      }

      if (isRefundEvent) {
        if (!attempt.razorpayPaymentId || attempt.razorpayPaymentId !== entity.payment_id) {
          const error = new Error("Refund payment ID does not match the payment attempt.");
          error.statusCode = 409;
          throw error;
        }
        if (!["CAPTURED", "REFUND_PENDING", "REFUNDED"].includes(attempt.status)) {
          const error = new Error("Refund received for a payment that is not captured.");
          error.statusCode = 409;
          throw error;
        }
        if (attempt.webhookEventIds.includes(eventId.trim())) return;

        const existingRefund = attempt.refunds.find((refund) => refund.razorpayRefundId === entity.id);
        if (existingRefund && (existingRefund.amountPaise !== entity.amount ||
            existingRefund.currency !== entity.currency)) {
          const error = new Error("Refund ID was previously recorded with different amount or currency.");
          error.statusCode = 409;
          throw error;
        }
        const nextStatus = payload.event === "refund.processed"
          ? "PROCESSED"
          : payload.event === "refund.failed" ? "FAILED" : "PENDING";
        if (existingRefund) {
          // Provider events can arrive out of order. A terminal processed state
          // must never be regressed by a delayed created/failed notification.
          if (existingRefund.status !== "PROCESSED" && nextStatus !== "PENDING") {
            existingRefund.status = nextStatus;
          }
          if (nextStatus === "PROCESSED" && !existingRefund.processedAt) {
            existingRefund.processedAt = new Date();
          }
        } else {
          attempt.refunds.push({
            razorpayRefundId: entity.id,
            amountPaise: entity.amount,
            currency: entity.currency,
            status: nextStatus,
            createdAtProvider: Number.isInteger(entity.created_at)
              ? new Date(entity.created_at * 1000) : null,
            processedAt: nextStatus === "PROCESSED" ? new Date() : null,
          });
        }

        const processedTotal = attempt.refunds
          .filter((refund) => refund.status === "PROCESSED")
          .reduce((sum, refund) => sum + refund.amountPaise, 0);
        const nonFailedTotal = attempt.refunds
          .filter((refund) => refund.status !== "FAILED")
          .reduce((sum, refund) => sum + refund.amountPaise, 0);
        if (!Number.isSafeInteger(processedTotal) || processedTotal > attempt.amountPaise ||
            !Number.isSafeInteger(nonFailedTotal) || nonFailedTotal > attempt.amountPaise) {
          const error = new Error("Refund amounts exceed the original captured payment amount.");
          error.statusCode = 409;
          throw error;
        }
        attempt.refundedAmountPaise = processedTotal;
        attempt.webhookEventIds.push(eventId.trim());
        if (processedTotal === attempt.amountPaise) {
          attempt.status = "REFUNDED";
          attempt.refundedAt = new Date();
          if (attempt.reconciliation) {
            attempt.reconciliation.status = "RESOLVED";
            attempt.reconciliation.resolution = "REFUNDED";
            attempt.reconciliation.resolvedAt = new Date();
          }
          await Order.updateOne(
            { _id: attempt.orderId, paymentStatus: { $in: ["PAID", "REFUND_PENDING", "REFUNDED"] } },
            { $set: { paymentStatus: "REFUNDED" } },
            { session }
          );
        } else if (attempt.status === "REFUND_PENDING") {
          await Order.updateOne(
            { _id: attempt.orderId, paymentStatus: "PAID" },
            { $set: { paymentStatus: "REFUND_PENDING" } },
            { session }
          );
        }
        await attempt.save({ session });
        return;
      }

      if (attempt.razorpayPaymentId && attempt.razorpayPaymentId !== entity.id) {
        const error = new Error("Webhook payment ID does not match the verified checkout payment.");
        error.statusCode = 409;
        throw error;
      }

      if (entity.amount !== attempt.amountPaise || entity.currency !== attempt.currency) {
        const error = new Error("Webhook amount or currency does not match the payment attempt.");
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
          {
            _id: attempt.orderId,
            status: "Pending",
            paymentStatus: "PENDING",
            stockState: "reserved",
          },
          { $set: { paymentStatus: "FAILED", status: "Cancelled", stockState: "released" } },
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
