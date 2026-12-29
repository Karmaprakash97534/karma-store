
const mongoose = require("mongoose");

const orderItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    // Optional for legacy orders created before seller allocation was introduced.
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "Seller", default: null, index: true },
    // Commission rate captured at checkout; later admin policy edits must not rewrite history.
    commissionRateBps: { type: Number, min: 0, max: 10000, default: null },
    fulfillmentStatus: { type: String, enum: ["Pending", "Processing", "Shipped", "Delivered"], default: "Pending" },
    name: { type: String, required: true },
    image: { type: String, default: "" },
    price: { type: Number, required: true, min: 0 },
    size: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    customer: {
      name: { type: String, required: true, trim: true },
      phone: { type: String, required: true, trim: true },
      address: { type: String, required: true, trim: true },
      city: { type: String, required: true, trim: true },
      state: { type: String, required: true, trim: true },
      pincode: { type: String, required: true, trim: true },
    },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: {
        validator: (items) => items.length > 0,
        message: "Order mein kam se kam ek product hona chahiye.",
      },
    },
    subtotal: { type: Number, required: true, min: 0 },
    shippingFee: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    // Unique checkout key makes client retries safe after network timeouts.
    idempotencyKey: { type: String, default: undefined },
    idempotencyRequestHash: { type: String, default: undefined },
    paymentMethod: { type: String, enum: ["COD", "Razorpay"], default: "COD" },
    paymentStatus: {
      type: String,
      enum: ["PENDING", "PAID", "FAILED", "REFUND_PENDING", "REFUNDED"],
      default: "PENDING",
      index: true,
    },
    status: {
      type: String,
      enum: ["Pending", "Confirmed", "Shipped", "Delivered", "Cancelled"],
      default: "Pending",
    },
    codCollectedAt: { type: Date, default: null },
    codCollectedByAdminId: { type: String, default: null },
    deliveredAt: { type: Date, default: null, index: true },
  },
  { timestamps: true }
);

orderSchema.index(
  { idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } }
);

module.exports = mongoose.model("Order", orderSchema);
