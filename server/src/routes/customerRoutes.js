const express = require("express");
const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const Order = require("../models/Order");
const requireCustomer = require("../middleware/requireCustomer");
const {
  hashPassword,
  verifyPassword,
  signAccessToken,
} = require("../utils/customerAuth");
const {
  createPasswordResetToken,
  hashPasswordResetToken,
  sendPasswordResetEmail,
} = require("../utils/customerPasswordReset");
const { createRateLimitKey, consumeRateLimit, clearRateLimit } = require("../utils/sellerRateLimit");

const router = express.Router();
const WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LIMIT = 8;
const REGISTER_LIMIT = 5;
const PASSWORD_RESET_LIMIT = 3;
const PASSWORD_RESET_GENERIC_MESSAGE = "If an account exists for that email, password reset instructions will be sent.";

function normalizeInput(body = {}) {
  return {
    name: String(body.name || "").trim(),
    email: String(body.email || "").trim().toLowerCase(),
    phone: String(body.phone || "").replace(/[\s-]/g, ""),
    password: typeof body.password === "string" ? body.password : "",
  };
}

function validateRegistration(value) {
  if (!value.name || value.name.length > 100) return "Name is required (maximum 100 characters).";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email) || value.email.length > 254) return "Enter a valid email address.";
  if (!/^[6-9]\d{9}$/.test(value.phone)) return "Enter a valid 10-digit Indian mobile number.";
  if (value.password.length < 12 || value.password.length > 128) return "Password must be 12 to 128 characters.";
  return null;
}

async function checkLimit(req, res, bucket, identifier, limit) {
  try {
    const key = createRateLimitKey(bucket, identifier);
    const result = await consumeRateLimit({
      collection: mongoose.connection.collection("customer_rate_limits"),
      key,
      limit,
      windowMs: WINDOW_MS,
    });
    if (!result.allowed) {
      res.set("Retry-After", String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
      res.status(429).json({ success: false, message: "Too many attempts. Please wait and try again." });
      return null;
    }
    return key;
  } catch (error) {
    console.error("Customer rate-limit storage error:", error.message);
    res.status(503).json({ success: false, message: "Customer authentication is temporarily unavailable." });
    return null;
  }
}

function publicCustomer(customer) {
  return {
    id: customer._id,
    name: customer.name,
    email: customer.email,
    phone: customer.phone,
    createdAt: customer.createdAt,
  };
}

router.post("/register", async (req, res) => {
  const value = normalizeInput(req.body);
  const validationError = validateRegistration(value);
  if (validationError) return res.status(400).json({ success: false, message: validationError });

  const limitKey = await checkLimit(req, res, "customer-register", req.ip || "unknown", REGISTER_LIMIT);
  if (!limitKey) return;

  try {
    // Fail before creating an account if the dedicated signing secret is missing.
    signAccessToken("507f1f77bcf86cd799439011");
    const passwordHash = await hashPassword(value.password);
    const customer = await Customer.create({
      name: value.name,
      email: value.email,
      phone: value.phone,
      passwordHash,
    });
    return res.status(201).json({
      success: true,
      message: "Customer account created successfully.",
      token: signAccessToken(customer._id, customer.sessionVersion ?? 0),
      customer: publicCustomer(customer),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: "An account with these details already exists." });
    }
    console.error("Customer registration error:", error.message);
    return res.status(500).json({ success: false, message: "Customer account could not be created." });
  }
});

router.post("/login", async (req, res) => {
  const value = normalizeInput(req.body);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email) || value.email.length > 254 ||
      !value.password || value.password.length > 128) {
    return res.status(400).json({ success: false, message: "Enter a valid email and password." });
  }

  const ipLimitKey = await checkLimit(req, res, "customer-login-ip", req.ip || "unknown", LOGIN_LIMIT);
  if (!ipLimitKey) return;
  const emailLimitKey = await checkLimit(req, res, "customer-login-email", value.email, LOGIN_LIMIT);
  if (!emailLimitKey) return;

  try {
    const customer = await Customer.findOne({ email: value.email }).select("+passwordHash");
    const valid = customer && customer.status === "active"
      ? await verifyPassword(value.password, customer.passwordHash)
      : false;
    if (!valid) {
      return res.status(401).json({ success: false, message: "Email or password is incorrect." });
    }
    // Keep the IP-wide bucket intact: a successful login to one account must not
    // reset the shared IP limit and enable password spraying against other accounts.
    await clearRateLimit({
      collection: mongoose.connection.collection("customer_rate_limits"),
      key: emailLimitKey,
    });
    return res.json({
      success: true,
      message: "Login successful.",
      token: signAccessToken(customer._id, customer.sessionVersion ?? 0),
      customer: publicCustomer(customer),
    });
  } catch (error) {
    console.error("Customer login error:", error.message);
    return res.status(500).json({ success: false, message: "Login could not be completed." });
  }
});


router.post("/forgot-password", async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ success: false, message: "Enter a valid email address." });
  }

  const ipLimitKey = await checkLimit(req, res, "customer-reset-ip", req.ip || "unknown", PASSWORD_RESET_LIMIT);
  if (!ipLimitKey) return;
  const emailLimitKey = await checkLimit(req, res, "customer-reset-email", email, PASSWORD_RESET_LIMIT);
  if (!emailLimitKey) return;

  try {
    const customer = await Customer.findOne({ email, status: "active" });
    if (!customer) {
      return res.status(202).json({ success: true, message: PASSWORD_RESET_GENERIC_MESSAGE });
    }

    const reset = createPasswordResetToken();
    await Customer.updateOne(
      { _id: customer._id, status: "active" },
      {
        $set: {
          passwordResetTokenHash: reset.tokenHash,
          passwordResetExpiresAt: reset.expiresAt,
        },
      }
    );

    // Dispatch delivery after preparing the response so account existence is not
    // exposed through a noticeably slower response for registered email addresses.
    void sendPasswordResetEmail({ email: customer.email, token: reset.token }).catch(async (deliveryError) => {
      // Remove an unusable token when delivery fails. Never log the address or token.
      console.error("Customer password reset email delivery failed:", deliveryError.message);
      try {
        await Customer.updateOne(
          { _id: customer._id, passwordResetTokenHash: reset.tokenHash },
          { $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 } }
        );
      } catch {
        console.error("Customer password reset token cleanup failed.");
      }
    });
    return res.status(202).json({ success: true, message: PASSWORD_RESET_GENERIC_MESSAGE });
  } catch (error) {
    console.error("Customer password reset request failed:", error.message);
    return res.status(202).json({ success: true, message: PASSWORD_RESET_GENERIC_MESSAGE });
  }
});

router.post("/reset-password", async (req, res) => {
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const tokenHash = hashPasswordResetToken(token);
  if (!tokenHash || password.length < 12 || password.length > 128) {
    return res.status(400).json({
      success: false,
      message: "The reset link is invalid or expired, or the new password does not meet the requirements.",
    });
  }

  const resetLimitKey = await checkLimit(
    req,
    res,
    "customer-reset-complete-ip",
    req.ip || "unknown",
    10
  );
  if (!resetLimitKey) return;

  try {
    // Avoid expensive password hashing for random or expired reset tokens.
    const eligibleCustomer = await Customer.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
      status: "active",
    }).select("_id");
    if (!eligibleCustomer) {
      return res.status(400).json({
        success: false,
        message: "The reset link is invalid or expired, or the new password does not meet the requirements.",
      });
    }

    const passwordHash = await hashPassword(password);
    const result = await Customer.updateOne(
      {
        _id: eligibleCustomer._id,
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { $gt: new Date() },
        status: "active",
      },
      {
        $set: {
          passwordHash,
          passwordChangedAt: new Date(),
        },
        $unset: {
          passwordResetTokenHash: 1,
          passwordResetExpiresAt: 1,
        },
        $inc: { sessionVersion: 1 },
      }
    );
    if (result.modifiedCount !== 1) {
      return res.status(400).json({
        success: false,
        message: "The reset link is invalid or expired, or the new password does not meet the requirements.",
      });
    }
    return res.json({ success: true, message: "Password updated. Please sign in with your new password." });
  } catch (error) {
    console.error("Customer password reset failed:", error.message);
    return res.status(500).json({ success: false, message: "Password could not be updated. Please try again." });
  }
});

router.get("/orders", requireCustomer, async (req, res) => {
  try {
    const rawLimit = req.query.limit;
    const rawPage = req.query.page;
    const isPositiveInteger = (value) => /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value));
    if ((rawLimit !== undefined && !isPositiveInteger(rawLimit)) ||
        (rawPage !== undefined && !isPositiveInteger(rawPage))) {
      return res.status(400).json({ success: false, message: "Page and limit must be whole numbers." });
    }
    const requestedLimit = rawLimit === undefined ? 20 : Number(rawLimit);
    const limit = Math.min(Math.max(requestedLimit, 1), 50);
    const requestedPage = rawPage === undefined ? 1 : Number(rawPage);
    const page = Math.max(requestedPage, 1);
    const filter = { customerId: req.customer._id };
    const total = await Order.countDocuments(filter);
    const pages = Math.ceil(total / limit);
    // Reject pages outside the customer's result set before building a MongoDB skip.
    // This prevents huge but safe-integer page values from creating enormous offsets.
    if (page > Math.max(pages, 1)) {
      return res.status(400).json({ success: false, message: "Requested page is outside the available order history." });
    }
    const orders = await Order.find(filter)
      .select("_id createdAt status items.productId items.name items.image items.price items.size items.quantity items.fulfillmentStatus subtotal shippingFee total paymentMethod paymentStatus deliveredAt")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    return res.json({
      success: true,
      orders,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("Customer order history error:", error.message);
    return res.status(500).json({ success: false, message: "Order history could not be loaded." });
  }
});

router.post("/logout", requireCustomer, async (req, res) => {
  try {
    await Customer.updateOne(
      { _id: req.customer._id, status: "active" },
      { $inc: { sessionVersion: 1 } }
    );
    return res.json({ success: true, message: "Customer session revoked successfully." });
  } catch (error) {
    console.error("Customer logout error:", error.message);
    return res.status(500).json({ success: false, message: "Session could not be revoked." });
  }
});

router.get("/me", requireCustomer, async (req, res) => {
  return res.json({ success: true, customer: publicCustomer(req.customer) });
});

module.exports = router;
