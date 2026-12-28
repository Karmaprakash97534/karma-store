"use strict";

const express = require("express");
const mongoose = require("mongoose");
const PaymentAttempt = require("../models/PaymentAttempt");
const Order = require("../models/Order");
const { verifyWebhookSignature } = require("../utils/razorpaySecurity");
const { applyPaymentEvent } = require("../utils/paymentState");

const router = express.Router();

function getEventEntity(payload) {
  const eventName = payload?.event;
  if (eventName === "refund.created" || eventName === "refund.processed") {
    return payload?.payload?.refund?.entity || null;
  }
  return payload?.payload?.payment?.entity || null;
}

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
  if (typeof eventId !== "string" || !eventId.trim() || typeof payload?.event !== "string") {
    return res.status(400).json({ success: false, message: "Webhook event metadata is missing." });
  }

  const entity = getEventEntity(payload);
  if (!entity || typeof entity.id !== "string") {
    return res.status(400).json({ success: false, message: "Webhook payment entity is missing." });
  }

  const isRefund = payload.event.startsWith("refund.");
  const lookup = isRefund
    ? { razorpayPaymentId: entity.payment_id, provider: "razorpay" }
    : { razorpayOrderId: entity.order_id, provider: "razorpay" };
  if (typeof (isRefund ? entity.payment_id : entity.order_id) !== "string") {
    return res.status(400).json({ success: false, message: "Webhook provider reference is missing." });
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const attempt = await PaymentAttempt.findOne(lookup).session(session);
      if (!attempt) {
        const error = new Error("Payment attempt not found.");
        error.statusCode = 404;
        throw error;
      }

      if (attempt.webhookEventIds.includes(eventId.trim())) return;

      if (!isRefund) {
        if (entity.amount !== attempt.amountPaise || entity.currency !== attempt.currency) {
          const error = new Error("Webhook amount or currency does not match the payment attempt.");
          error.statusCode = 409;
          throw error;
        }
      }

      const transition = applyPaymentEvent(attempt, { id: eventId.trim(), event: payload.event });
      if (transition.ignored || transition.conflict) {
        const error = new Error("Webhook event is not valid for the current payment state.");
        error.statusCode = 409;
        throw error;
      }
      if (!transition.accepted) return;

      const update = {
        status: transition.status,
        webhookEventIds: transition.webhookEventIds,
      };
      if (!isRefund && entity.id.startsWith("pay_")) update.razorpayPaymentId = entity.id;
      if (transition.status === "AUTHORIZED") update.verifiedAt = new Date();
      if (transition.status === "CAPTURED") update.capturedAt = new Date();
      if (transition.status === "REFUNDED") update.refundedAt = new Date();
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
      } else if (transition.status === "REFUND_PENDING") {
        orderUpdate.paymentStatus = "REFUND_PENDING";
      } else if (transition.status === "REFUNDED") {
        orderUpdate.paymentStatus = "REFUNDED";
      } else if (transition.status === "FAILED") {
        orderUpdate.paymentStatus = "FAILED";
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
