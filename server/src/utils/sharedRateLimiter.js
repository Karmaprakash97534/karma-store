const crypto = require("node:crypto");
const mongoose = require("mongoose");

const INDEX_NAME = "karvio_rate_limit_expiry";

function createRateLimiter({ scope, limit, windowMs, collectionProvider = () => mongoose.connection.db.collection("rate_limit_counters"), now = Date.now }) {
  if (!scope || !Number.isInteger(limit) || limit < 1 || !Number.isInteger(windowMs) || windowMs < 1000) {
    throw new TypeError("A scope, positive limit, and window of at least 1 second are required.");
  }

  let indexPromise;
  return async function rateLimit(req, res, next) {
    try {
      const collection = collectionProvider();
      if (!collection) throw new Error("MongoDB rate-limit collection is unavailable.");
      if (!indexPromise) {
        indexPromise = collection.createIndex(
          { expiresAt: 1 },
          { expireAfterSeconds: 0, name: INDEX_NAME }
        ).catch((error) => {
          indexPromise = null;
          throw error;
        });
      }
      await indexPromise;

      const ip = String(req.ip || req.socket?.remoteAddress || "unknown");
      const ipHash = crypto.createHash("sha256").update(ip).digest("hex");
      const current = now();
      const windowStart = Math.floor(current / windowMs) * windowMs;
      const expiresAt = new Date(windowStart + windowMs * 2);
      const id = scope + ":" + ipHash + ":" + windowStart;
      const result = await collection.findOneAndUpdate(
        { _id: id },
        { $inc: { count: 1 }, $setOnInsert: { expiresAt, scope } },
        { upsert: true, returnDocument: "after" }
      );
      const counter = result?.value || result;
      if (!counter || typeof counter.count !== "number") throw new Error("Rate-limit counter update returned no document.");
      if (counter.count > limit) {
        return res.status(429).json({ success: false, message: "Too many requests. Please try again later." });
      }
      return next();
    } catch (error) {
      console.error("KARVIO rate limiter unavailable:", error.message);
      return res.status(503).json({ success: false, message: "Security protection is temporarily unavailable. Please try again shortly." });
    }
  };
}

module.exports = { createRateLimiter };
