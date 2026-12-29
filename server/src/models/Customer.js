const mongoose = require("mongoose");

const customerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    phone: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    status: { type: String, enum: ["active", "suspended"], default: "active", index: true },
    passwordChangedAt: { type: Date, default: null },
    passwordResetTokenHash: { type: String, default: null, select: false },
    passwordResetExpiresAt: { type: Date, default: null, select: false },
    sessionVersion: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

customerSchema.index({ email: 1 }, { unique: true, name: "customer_email_unique" });
customerSchema.index({ phone: 1 }, { unique: true, name: "customer_phone_unique" });

customerSchema.pre("validate", function normalizeCustomer() {
  if (this.email) this.email = this.email.trim().toLowerCase();
  if (this.phone) this.phone = this.phone.replace(/[\s-]/g, "");
});

module.exports = mongoose.model("Customer", customerSchema);
