const mongoose = require("mongoose");

const returnStatusHistorySchema = new mongoose.Schema({
  status: { type: String, enum: ["Requested", "Approved", "Rejected", "Received", "Refunded"], required: true },
  actor: { type: String, enum: ["customer", "admin"], required: true },
  adminId: { type: String, default: null },
  note: { type: String, default: "", maxlength: 500 },
  inspectionNote: { type: String, default: "", maxlength: 500 },
  restockable: { type: Boolean, default: null },
  externalRefundReference: { type: String, default: null, maxlength: 120 },
  createdAt: { type: Date, default: Date.now, required: true },
}, { _id: false });

const returnRequestSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    itemIndex: { type: Number, required: true, min: 0 },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", default: null },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "Seller", default: null },
    productName: { type: String, required: true, trim: true },
    size: { type: String, required: true, trim: true },
    requestedQuantity: { type: Number, required: true, min: 1 },
    unitPricePaise: { type: Number, required: true, min: 0 },
    refundAmountPaise: { type: Number, required: true, min: 0 },
    reason: {
      type: String,
      enum: ["Damaged", "Wrong item", "Size or fit", "Not as described", "Other"],
      required: true,
    },
    customerNote: { type: String, default: "", maxlength: 500 },
    statusHistory: { type: [returnStatusHistorySchema], default: [] },
    status: {
      type: String,
      enum: ["Requested", "Approved", "Rejected", "Received", "Refunded"],
      default: "Requested",
      index: true,
    },
    adminNote: { type: String, default: "", maxlength: 500 },
    inspectionNote: { type: String, default: "", maxlength: 500 },
    restockable: { type: Boolean, default: null },
    reviewedByAdminId: { type: String, default: null },
    externalRefundReference: { type: String, default: null, maxlength: 120 },
    refundedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

returnRequestSchema.index({ orderId: 1, itemIndex: 1 }, { unique: true });

module.exports = mongoose.model("ReturnRequest", returnRequestSchema);
