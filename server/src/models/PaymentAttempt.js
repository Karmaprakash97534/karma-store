const mongoose = require("mongoose");

const paymentAttemptSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      index: true,
    },
    provider: {
      type: String,
      enum: ["razorpay"],
      default: "razorpay",
      required: true,
    },
    status: {
      type: String,
      enum: [
        "CREATED",
        "AUTHORIZED",
        "CAPTURED",
        "FAILED",
        "CANCELLED",
        "EXPIRED",
        "REFUND_PENDING",
        "REFUNDED",
      ],
      default: "CREATED",
      required: true,
      index: true,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Payment amount must be a safe integer in paise.",
      },
    },
    currency: { type: String, enum: ["INR"], default: "INR", required: true },
    requestFingerprint: { type: String, default: null, maxlength: 64 },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      minlength: 8,
      maxlength: 128,
    },
    razorpayOrderId: { type: String, default: null, trim: true },
    razorpayPaymentId: { type: String, default: null, trim: true },
    webhookEventIds: { type: [String], default: [] },
    expiresAt: { type: Date, required: true, index: true },
    verifiedAt: { type: Date, default: null },
    capturedAt: { type: Date, default: null },
    refundedAt: { type: Date, default: null },
    failureCode: { type: String, default: null, maxlength: 80 },
  },
  { timestamps: true }
);

// Idempotency is scoped to a checkout attempt; provider IDs must never map to
// multiple local attempts. Sparse indexes allow fields to remain unset initially.
paymentAttemptSchema.index({ idempotencyKey: 1 }, { unique: true });
paymentAttemptSchema.index(
  { razorpayOrderId: 1 },
  { unique: true, partialFilterExpression: { razorpayOrderId: { $type: "string" } } }
);
paymentAttemptSchema.index(
  { razorpayPaymentId: 1 },
  { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: "string" } } }
);
paymentAttemptSchema.index({ orderId: 1, createdAt: -1 });

module.exports = mongoose.model("PaymentAttempt", paymentAttemptSchema);
