"use strict";

const express = require("express");
const mongoose = require("mongoose");
const PaymentAttempt = require("../models/PaymentAttempt");
const Order = require("../models/Order");
const { verifyWebhookSignature } = require("../utils/razorpaySecurity");
const { applyPaymentEvent } = require("../utils/paymentState");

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

      if (entity.amount !== attempt.amountPaise || entity.currency !== attempt.currency) {
        const error = new Error("Webhook amount or currency does not match the payment attempt.");
        error.statusCode = 409;
        throw error;
      }

      const transition = applyPaymentEvent(attempt, { id: eventId.trim(), event: payload.event });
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

      const orderUpdate = {};
      if (transition.status === "CAPTURED") {
        orderUpdate.paymentStatus = "PAID";
        orderUpdate.status = "Confirmed";
      } else if (transition.status === "FAILED") {
        orderUpdate.paymentStatus = "FAILED";
      } else if (transition.reconciliationRequired) {
        // Funds are captured, but this terminal attempt is not safe to fulfil.
        orderUpdate.paymentStatus = "REFUND_PENDING";
      }
      if (Object.keys(orderUpdate).length) {
        await Order.updateOne({ _id: attempt.orderId }, { $set: orderUpdate }, { session });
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
