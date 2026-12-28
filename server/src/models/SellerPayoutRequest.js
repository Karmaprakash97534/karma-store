const mongoose = require("mongoose");

const sellerPayoutRequestSchema = new mongoose.Schema({
  sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "Seller", required: true, index: true },
  amountPaise: { type: Number, required: true, min: 1 },
  status: {
    type: String,
    enum: ["Requested", "Approved", "Rejected", "Paid"],
    default: "Requested",
    index: true,
  },
  sellerNote: { type: String, trim: true, maxlength: 300, default: "" },
  adminNote: { type: String, trim: true, maxlength: 300, default: "" },
  paymentReference: { type: String, trim: true, maxlength: 120, default: "" },
  reviewedByAdminId: { type: String, default: null },
  paidAt: { type: Date, default: null },
}, { timestamps: true });

sellerPayoutRequestSchema.index({ sellerId: 1, createdAt: -1 });

module.exports = mongoose.model("SellerPayoutRequest", sellerPayoutRequestSchema);
