const crypto = require("crypto");
const express = require("express");
const { signAdminToken } = require("../utils/adminAuth");

const router = express.Router();
const attemptsByIp = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

function getAttemptState(ip) {
  const now = Date.now();
  let state = attemptsByIp.get(ip);
  if (!state || now - state.startedAt >= WINDOW_MS) {
    state = { count: 0, startedAt: now };
    attemptsByIp.set(ip, state);
  }
  return state;
}

router.post("/login", (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const attempts = getAttemptState(ip);
  if (attempts.count >= MAX_ATTEMPTS) {
    return res.status(429).json({ success: false, message: "Too many admin login attempts. Try again in 15 minutes." });
  }

  attempts.count += 1;
  const expected = process.env.ADMIN_PASSWORD;
  const supplied = String(req.body?.password || "");

  if (!expected || Buffer.byteLength(expected) < 12) {
    return res.status(503).json({ success: false, message: "Admin password is not configured securely on the server." });
  }
  if (!safeEqual(supplied, expected)) {
    return res.status(401).json({ success: false, message: "Admin password is incorrect." });
  }

  try {
    const accessToken = signAdminToken();
    attemptsByIp.delete(ip);
    return res.json({
      success: true,
      accessToken,
      tokenType: "Bearer",
      expiresIn: 7200,
    });
  } catch (error) {
    console.error("Admin login configuration error:", error.message);
    return res.status(503).json({ success: false, message: "Admin authentication is not configured." });
  }
});

module.exports = router;
