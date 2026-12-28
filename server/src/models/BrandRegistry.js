const mongoose = require("mongoose");

const brandRegistrySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  normalizedName: { type: String, required: true, trim: true, lowercase: true, unique: true, maxlength: 80 },
  slug: { type: String, required: true, trim: true, lowercase: true, index: true },
  verificationStatus: { type: String, enum: ["unverified", "verified", "rejected"], default: "unverified", required: true, index: true },
  evidenceUrl: { type: String, default: "", maxlength: 500 },
  adminNote: { type: String, default: "", maxlength: 500 },
  reviewedByAdminId: { type: String, default: null },
  reviewedAt: { type: Date, default: null },
}, { timestamps: true });

module.exports = mongoose.model("BrandRegistry", brandRegistrySchema);
