const mongoose = require("mongoose");

const rateLimitAttemptSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    count: { type: Number, required: true, min: 1 },
    windowStartedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);

// MongoDB removes expired counters automatically; the unique key coordinates API instances.
rateLimitAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("RateLimitAttempt", rateLimitAttemptSchema);
