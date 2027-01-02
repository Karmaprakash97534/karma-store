const mongoose = require("mongoose");

const reconciliationSchema = new mongoose.Schema({
  status: {
    type: String,
    enum: ["REQUIRED", "IN_REVIEW", "REFUND_REQUESTED", "RESOLVED"],
    default: "REQUIRED",
  },
  reason: { type: String, enum: ["CAPTURE_AFTER_TERMINAL_ATTEMPT", "ADMIN_CANCELLED_AFTER_CAPTURE", "PROVIDER_ORDER_NOT_FOUND"], required: true },
  providerPaymentId: {
    type: String,
    default: null,
    trim: true,
    required: function requiredForCaptureReconciliation() {
      return this.reason !== "PROVIDER_ORDER_NOT_FOUND";
    },
  },
  detectedAt: { type: Date, required: true, default: Date.now },
  resolvedAt: { type: Date, default: null },
  resolution: { type: String, enum: ["REFUNDED", "MANUAL_REVIEW"], default: null },
}, { _id: false });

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
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      minlength: 8,
      maxlength: 128,
    },
    razorpayOrderId: { type: String, default: null, trim: true },
    // Persist the provider receipt before the network call so unknown outcomes can be reconciled.
    razorpayReceipt: { type: String, default: null, trim: true, maxlength: 40 },
    razorpayPaymentId: { type: String, default: null, trim: true },
    extraCaptures: [{ _id: false, providerPaymentId: { type: String, required: true, trim: true }, amountPaise: { type: Number, required: true, min: 1 }, currency: { type: String, enum: ["INR"], required: true }, detectedAt: { type: Date, required: true, default: Date.now } }],
    webhookEventIds: { type: [String], default: [] },
    reconciliation: { type: reconciliationSchema, default: null },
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
  { unique: true, sparse: true }
);
paymentAttemptSchema.index(
  { razorpayPaymentId: 1 },
  { unique: true, sparse: true }
);
paymentAttemptSchema.index({ orderId: 1, createdAt: -1 });
paymentAttemptSchema.index({ failureCode: 1, razorpayReceipt: 1, createdAt: 1 });

module.exports = mongoose.model("PaymentAttempt", paymentAttemptSchema);
