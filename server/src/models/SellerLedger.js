const mongoose = require("mongoose");

// Append-only COD settlement credit. All monetary amounts are integer paise.
const sellerLedgerSchema = new mongoose.Schema({
  sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "Seller", required: true, index: true },
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, index: true },
  entryType: { type: String, enum: ["COD_COLLECTION"], required: true },
  grossAmountPaise: { type: Number, required: true, min: 0 },
  commissionAmountPaise: { type: Number, required: true, min: 0 },
  netAmountPaise: { type: Number, required: true, min: 0 },
  commissionRateSnapshots: [{ type: Number, min: 0, max: 10000 }],
  commissionPolicyVersionSnapshots: [{ type: Number, min: 0 }],
  currency: { type: String, enum: ["INR"], default: "INR" },
  confirmedByAdminId: { type: String, required: true },
}, { timestamps: true, strict: true });

sellerLedgerSchema.index({ sellerId: 1, orderId: 1, entryType: 1 }, { unique: true });

module.exports = mongoose.model("SellerLedger", sellerLedgerSchema);
