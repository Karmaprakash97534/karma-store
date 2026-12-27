const mongoose = require("mongoose");

const sellerApplicationSchema = new mongoose.Schema(
  {
    businessName: { type: String, required: true, trim: true, maxlength: 120 },
    ownerName: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    phone: { type: String, required: true, trim: true },
    gstin: { type: String, trim: true, uppercase: true, default: "" },
    businessAddress: { type: String, required: true, trim: true, maxlength: 500 },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: "" },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

sellerApplicationSchema.index({ email: 1 }, { unique: true });

module.exports = mongoose.model("SellerApplication", sellerApplicationSchema);
