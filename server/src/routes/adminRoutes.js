const express = require("express");
const mongoose = require("mongoose");
const { signAdminToken } = require("../utils/adminAuth");
const { createRateLimitKey, consumeRateLimit, clearRateLimit } = require("../utils/sellerRateLimit");

const router = express.Router();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const RATE_LIMIT_COLLECTION = "seller_rate_limits";

function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && a.length > 0 && cryptoTimingSafeEqual(a, b);
}

function cryptoTimingSafeEqual(a, b) {
  return require("crypto").timingSafeEqual(a, b);
}

router.post("/login", async (req, res) => {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || Buffer.byteLength(expected) < 12) {
    return res.status(503).json({ success: false, message: "Admin password is not configured securely on the server." });
  }

  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const collection = mongoose.connection.collection(RATE_LIMIT_COLLECTION);
  const key = createRateLimitKey("admin-login", ip);

  try {
    const limit = await consumeRateLimit({ collection, key, limit: MAX_ATTEMPTS, windowMs: WINDOW_MS });
    if (!limit.allowed) {
      const retryAfterSeconds = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
      res.set("Retry-After", String(retryAfterSeconds));
      return res.status(429).json({ success: false, message: "Too many admin login attempts. Try again later." });
    }

    const supplied = typeof req.body?.password === "string" ? req.body.password : "";
    if (!safeEqual(supplied, expected)) {
      return res.status(401).json({ success: false, message: "Admin password is incorrect." });
    }

    const accessToken = signAdminToken();
    await clearRateLimit({ collection, key });
    return res.json({
      success: true,
      accessToken,
      tokenType: "Bearer",
      expiresIn: 7200,
    });
  } catch (error) {
    console.error("Admin login rate-limit/auth error:", error.message);
    return res.status(503).json({ success: false, message: "Admin login is temporarily unavailable." });
  }
});

module.exports = router;
