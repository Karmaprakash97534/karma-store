const crypto = require("crypto");
const express = require("express");
const mongoose = require("mongoose");
const { signAdminToken } = require("../utils/adminAuth");
const { createRateLimitKey, consumeRateLimit, clearRateLimit } = require("../utils/sellerRateLimit");

const router = express.Router();

const Order = require("../models/Order");
const Product = require("../models/Product");
const Seller = require("../models/Seller");
const SellerApplication = require("../models/SellerApplication");
const ReturnRequest = require("../models/ReturnRequest");
const QuoteRequest = require("../models/QuoteRequest");

router.get("/dashboard/summary", async (req, res, next) => {
  // Dashboard data is private; keep authorization on the API, not only in the portal.
  const requireAdmin = require("../middleware/requireAdmin");
  return requireAdmin(req, res, async () => {
    try {
      const now = new Date();
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      const [
        activeProducts, totalProducts, activeSellers, pendingSellerApplications,
        pendingOrders, totalOrders, recentOrders, lowStockProducts,
        pendingReturns, pendingQuotes, gmvResult, recentGmvResult,
      ] = await Promise.all([
        Product.countDocuments({ active: true }),
        Product.countDocuments({}),
        Seller.countDocuments({ status: "active" }),
        SellerApplication.countDocuments({ status: "pending" }),
        Order.countDocuments({ status: { $in: ["Pending", "Confirmed", "Shipped"] } }),
        Order.countDocuments({ status: { $ne: "Cancelled" } }),
        Order.find({ status: { $ne: "Cancelled" } })
          .select("_id total status paymentMethod createdAt")
          .sort({ createdAt: -1 }).limit(5).lean(),
        Product.countDocuments({ active: true, stock: { $lte: 5 } }),
        ReturnRequest.countDocuments({ status: "Requested" }),
        QuoteRequest.countDocuments({ status: "Pending" }),
        Order.aggregate([
          { $match: { status: { $ne: "Cancelled" } } },
          { $group: { _id: null, amount: { $sum: "$total" } } },
        ]),
        Order.aggregate([
          { $match: { status: { $ne: "Cancelled" }, createdAt: { $gte: thirtyDaysAgo } } },
          { $group: { _id: null, amount: { $sum: "$total" } } },
        ]),
      ]);

      return res.json({
        success: true,
        generatedAt: now.toISOString(),
        periodDays: 30,
        metrics: {
          activeProducts,
          totalProducts,
          activeSellers,
          pendingSellerApplications,
          pendingOrders,
          totalOrders,
          lowStockProducts,
          pendingReturns,
          pendingQuotes,
          // GMV is order value, not platform revenue, profit, or seller payout.
          gmv: Number(gmvResult[0]?.amount || 0),
          last30DaysGmv: Number(recentGmvResult[0]?.amount || 0),
        },
        recentOrders,
      });
    } catch (error) {
      console.error("Admin dashboard summary error:", error.message);
      return res.status(500).json({ success: false, message: "Dashboard summary could not be loaded." });
    }
  });
});

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const RATE_LIMIT_COLLECTION = "seller_rate_limits";

function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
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
