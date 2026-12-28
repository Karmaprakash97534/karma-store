const mongoose = require("mongoose");

const brandVerificationAuditSchema = new mongoose.Schema({
  brandRegistryId: { type: mongoose.Schema.Types.ObjectId, ref: "BrandRegistry", required: true, index: true },
  brandName: { type: String, required: true, maxlength: 80 },
  previousStatus: { type: String, enum: ["unverified", "verified", "rejected"], required: true },
  newStatus: { type: String, enum: ["unverified", "verified", "rejected"], required: true },
  evidenceUrl: { type: String, default: "", maxlength: 500 },
  note: { type: String, default: "", maxlength: 500 },
  adminId: { type: String, required: true },
}, { timestamps: true });

brandVerificationAuditSchema.index({ brandRegistryId: 1, createdAt: -1 });

module.exports = mongoose.model("BrandVerificationAudit", brandVerificationAuditSchema);
