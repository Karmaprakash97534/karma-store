const mongoose = require("mongoose");

const sellerSchema = new mongoose.Schema(
  {
    applicationId: { type: mongoose.Schema.Types.ObjectId, ref: "SellerApplication", required: true, unique: true },
    businessName: { type: String, required: true, trim: true, maxlength: 120 },
    ownerName: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254, unique: true },
    phone: { type: String, required: true, trim: true },
    passwordHash: { type: String, default: null, select: false },
    activationTokenHash: { type: String, default: null, select: false },
    activationExpiresAt: { type: Date, default: null },
    status: { type: String, enum: ["pending_activation", "active", "suspended"], default: "pending_activation", index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Seller", sellerSchema);
