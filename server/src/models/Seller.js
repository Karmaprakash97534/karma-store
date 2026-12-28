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
    // Null means the admin has not approved a commission policy for this seller yet.
    commissionRateBps: { type: Number, min: 0, max: 10000, default: null },
    // Compare-and-swap version serializes concurrent payout requests; balances derive from ledger records.
    walletReservationLockToken: { type: String, default: null },
    walletReservationLockUntil: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Seller", sellerSchema);
