const mongoose = require("mongoose");

// Commission policies are immutable snapshots. A policy change creates a new
// version; historical order lines keep the rate snapshot captured at checkout.
const sellerCommissionPolicySchema = new mongoose.Schema({
  sellerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Seller",
    required: true,
    immutable: true,
    index: true,
  },
  version: { type: Number, required: true, min: 1, immutable: true },
  commissionRateBps: { type: Number, required: true, min: 0, max: 10000, immutable: true },
  effectiveFrom: { type: Date, required: true, immutable: true },
  createdByAdminId: { type: String, required: true, immutable: true },
  changeReason: { type: String, trim: true, maxlength: 300, default: "", immutable: true },
  currency: { type: String, enum: ["INR"], default: "INR", immutable: true },
}, { timestamps: true, strict: true });

sellerCommissionPolicySchema.index({ sellerId: 1, version: 1 }, { unique: true });
sellerCommissionPolicySchema.index({ sellerId: 1, effectiveFrom: -1, version: -1 });

module.exports = mongoose.model("SellerCommissionPolicy", sellerCommissionPolicySchema);
