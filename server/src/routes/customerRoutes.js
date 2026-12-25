const express = require("express");
const Customer = require("../models/Customer");
const Order = require("../models/Order");
const { hashPassword, verifyPassword, signCustomerToken } = require("../utils/customerAuth");
const { requireCustomer } = require("../middleware/requireCustomer");

const router = express.Router();
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

function attemptState(key) {
  const now = Date.now();
  let state = attempts.get(key);
  if (!state || now - state.startedAt >= WINDOW_MS) {
    // Bound the in-memory limiter so rotating source IPs cannot grow it forever.
    if (!attempts.has(key) && attempts.size >= 5000) {
      for (const [oldKey, oldState] of attempts) {
        if (now - oldState.startedAt >= WINDOW_MS) attempts.delete(oldKey);
      }
      while (attempts.size >= 5000) {
        const oldestKey = attempts.keys().next().value;
        if (oldestKey === undefined) break;
        attempts.delete(oldestKey);
      }
    }
    state = { count: 0, startedAt: now };
    attempts.set(key, state);
  }
  return state;
}

function publicCustomer(customer) {
  return { id: customer._id, name: customer.name, email: customer.email, emailVerified: Boolean(customer.emailVerified) };
}

router.post("/register", async (req, res) => {
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!name || name.length > 100) return res.status(400).json({ success: false, message: "Name is required (maximum 100 characters)." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return res.status(400).json({ success: false, message: "Enter a valid email address." });
  if (password.length < 12 || password.length > 128) return res.status(400).json({ success: false, message: "Password must be 12 to 128 characters." });
  try {
    const customer = await Customer.create({ name, email, passwordHash: await hashPassword(password), emailVerified: false });
    let accessToken;
    try { accessToken = signCustomerToken(customer._id); }
    catch (error) {
      await Customer.deleteOne({ _id: customer._id });
      console.error("Customer JWT configuration error:", error.message);
      return res.status(503).json({ success: false, message: "Customer authentication is not configured." });
    }
    return res.status(201).json({ success: true, accessToken, tokenType: "Bearer", expiresIn: 604800, customer: publicCustomer(customer), notice: "Email address is not verified yet." });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: "An account already exists for this email." });
    console.error("Customer registration error:", error.message);
    return res.status(500).json({ success: false, message: "Could not create customer account." });
  }
});

router.post("/login", async (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const state = attemptState(ip);
  if (state.count >= MAX_ATTEMPTS) return res.status(429).json({ success: false, message: "Too many login attempts. Try again in 15 minutes." });
  state.count += 1;
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length > 128) return res.status(400).json({ success: false, message: "Enter a valid email and password." });
  try {
    const customer = await Customer.findOne({ email }).select("+passwordHash");
    if (!customer || !(await verifyPassword(password, customer.passwordHash))) return res.status(401).json({ success: false, message: "Email or password is incorrect." });
    attempts.delete(ip);
    const accessToken = signCustomerToken(customer._id);
    return res.json({ success: true, accessToken, tokenType: "Bearer", expiresIn: 604800, customer: publicCustomer(customer), notice: customer.emailVerified ? undefined : "Email address is not verified yet." });
  } catch (error) {
    console.error("Customer login error:", error.message);
    return res.status(503).json({ success: false, message: "Customer login is temporarily unavailable. Check server authentication configuration." });
  }
});

router.get("/me", requireCustomer, (req, res) => res.json({ success: true, customer: publicCustomer(req.customer) }));

router.get("/me/orders", requireCustomer, async (req, res) => {
  try {
    const page = Math.max(1, Math.min(100000, Number.parseInt(req.query.page, 10) || 1));
    const limit = Math.max(1, Math.min(50, Number.parseInt(req.query.limit, 10) || 10));
    const filter = { customerId: req.customer._id };
    const [orders, total] = await Promise.all([
      Order.find(filter).select("_id createdAt status items subtotal shippingFee total paymentMethod customer.name customer.city customer.state customer.pincode").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Order.countDocuments(filter),
    ]);
    return res.json({ success: true, orders, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (error) {
    console.error("Customer order history error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load your orders." });
  }
});

module.exports = router;
