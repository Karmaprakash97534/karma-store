"use strict";

const express = require("express");
const mongoose = require("mongoose");
const PaymentAttempt = require("../models/PaymentAttempt");
const Order = require("../models/Order");
const { verifyCheckoutSignature } = require("../utils/razorpaySecurity");

const router = express.Router();

router.post("/verify", async (req, res) => {
  const {
    attemptId,
    razorpay_order_id: razorpayOrderId,
    razorpay_payment_id: razorpayPaymentId,
    razorpay_signature: razorpaySignature,
  } = req.body || {};

  if (!mongoose.isValidObjectId(attemptId) ||
      typeof razorpayOrderId !== "string" || !/^order_[A-Za-z0-9]+$/.test(razorpayOrderId) ||
      typeof razorpayPaymentId !== "string" || !/^pay_[A-Za-z0-9]+$/.test(razorpayPaymentId) ||
      typeof razorpaySignature !== "string" || !/^[a-f0-9]{64}$/i.test(razorpaySignature)) {
    return res.status(400).json({ success: false, message: "Payment verification details are invalid." });
  }

  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keySecret || String(process.env.RAZORPAY_MODE || "test").toLowerCase() !== "test") {
    return res.status(503).json({ success: false, message: "Payment verification is not configured for test mode." });
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const attempt = await PaymentAttempt.findById(attemptId).session(session);
      if (!attempt) {
        const error = new Error("Payment attempt was not found.");
        error.statusCode = 404;
        throw error;
      }
      if (attempt.razorpayOrderId !== razorpayOrderId) {
        const error = new Error("Payment order does not match this attempt.");
        error.statusCode = 409;
        throw error;
      }
      if (attempt.expiresAt <= new Date()) {
        const error = new Error("Payment attempt has expired.");
        error.statusCode = 409;
        throw error;
      }
      if (["FAILED", "CANCELLED", "EXPIRED", "REFUND_PENDING", "REFUNDED"].includes(attempt.status)) {
        const error = new Error("This payment attempt is no longer payable.");
        error.statusCode = 409;
        throw error;
      }
      if (!verifyCheckoutSignature({
        orderId: razorpayOrderId,
        paymentId: razorpayPaymentId,
        signature: razorpaySignature,
        keySecret,
      })) {
        const error = new Error("Payment signature verification failed.");
        error.statusCode = 400;
        throw error;
      }
      const order = await Order.findById(attempt.orderId).session(session);
      // A signed browser verification may arrive after the webhook has already
      // captured the payment. Return idempotent success only when the matching
      // payment is still reflected as PAID on a non-cancelled order.
      if (attempt.status === "CAPTURED") {
        if (attempt.razorpayPaymentId !== razorpayPaymentId) {
          const error = new Error("A different payment is already attached to this attempt.");
          error.statusCode = 409;
          throw error;
        }
        if (!order || order.paymentStatus !== "PAID" || order.status === "Cancelled") {
          const error = new Error("Captured payment requires reconciliation; order is not confirmed as paid.");
          error.statusCode = 409;
          throw error;
        }
        result = { status: attempt.status, alreadyVerified: true };
        return;
      }
      if (!order || order.status !== "Pending" || order.paymentStatus !== "PENDING") {
        const error = new Error("Order is not awaiting payment.");
        error.statusCode = 409;
        throw error;
      }
      if (attempt.razorpayPaymentId && attempt.razorpayPaymentId !== razorpayPaymentId) {
        const error = new Error("A different payment is already attached to this attempt.");
        error.statusCode = 409;
        throw error;
      }
      if (attempt.status === "CREATED") {
        attempt.status = "AUTHORIZED";
        attempt.verifiedAt = new Date();
      }
      attempt.razorpayPaymentId = razorpayPaymentId;
      await attempt.save({ session });
      result = { status: attempt.status, alreadyVerified: false };
    }, {
      readPreference: "primary",
      readConcern: { level: "snapshot" },
      writeConcern: { w: "majority" },
    });
    return res.status(200).json({
      success: true,
      verified: true,
      paymentStatus: result.status,
      message: result.status === "CAPTURED"
        ? "Payment is captured."
        : "Payment signature verified. Final confirmation is pending the signed provider webhook.",
    });
  } catch (error) {
    const status = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    if (status >= 500) console.error("Razorpay checkout verification failed:", error.message);
    return res.status(status).json({
      success: false,
      message: status >= 500 ? "Could not verify payment right now." : error.message,
    });
  } finally {
    await session.endSession();
  }
});

module.exports = router;
