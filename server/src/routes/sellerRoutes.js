const crypto = require("crypto");
const express = require("express");
const SellerApplication = require("../models/SellerApplication");
const Seller = require("../models/Seller");
const requireSeller = require("../middleware/requireSeller");
const {
  hashToken,
  hashPassword,
  verifyPassword,
  signAccessToken,
  createActivationToken,
} = require("../utils/sellerAuth");

const router = express.Router();
const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 10;

function requireAdmin(req, res, next) {
  const expected = process.env.ADMIN_PASSWORD;
  const supplied = req.get("x-admin-password");
  if (!expected) return res.status(503).json({ success: false, message: "Admin access is not configured." });
  if (!supplied || supplied !== expected) return res.status(401).json({ success: false, message: "Unauthorized." });
  next();
}

function validateApplication(body) {
  const value = {
    businessName: String(body.businessName || "").trim(),
    ownerName: String(body.ownerName || "").trim(),
    email: String(body.email || "").trim().toLowerCase(),
    phone: String(body.phone || "").replace(/[\s-]/g, ""),
    gstin: String(body.gstin || "").trim().toUpperCase(),
    businessAddress: String(body.businessAddress || "").trim(),
  };
  if (!value.businessName || value.businessName.length > 120) return { error: "Business name is required (max 120 characters)." };
  if (!value.ownerName || value.ownerName.length > 100) return { error: "Owner name is required (max 100 characters)." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email) || value.email.length > 254) return { error: "Enter a valid email address." };
  if (!/^[6-9]\d{9}$/.test(value.phone)) return { error: "Enter a valid 10-digit Indian mobile number." };
  if (value.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value.gstin)) return { error: "Enter a valid GSTIN or leave it blank." };
  if (!value.businessAddress || value.businessAddress.length > 500) return { error: "Business address is required (max 500 characters)." };
  return { value };
}

function sameHash(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && left.length > 0 && crypto.timingSafeEqual(left, right);
}

function getAttemptState(key) {
  const now = Date.now();
  let state = loginAttempts.get(key);
  if (!state || now - state.startedAt >= LOGIN_WINDOW_MS) {
    state = { count: 0, startedAt: now };
    loginAttempts.set(key, state);
  }
  return state;
}

// Public seller application. Applications remain pending until admin review.
router.post("/applications", async (req, res) => {
  const validation = validateApplication(req.body || {});
  if (validation.error) return res.status(400).json({ success: false, message: validation.error });
  try {
    const application = await SellerApplication.create(validation.value);
    return res.status(201).json({
      success: true,
      message: "Seller application submitted. KARVIO will review it before seller access is enabled.",
      applicationId: application._id,
      status: application.status,
    });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ success: false, message: "An application already exists for this email." });
    console.error("Seller application error:", err.message);
    return res.status(500).json({ success: false, message: "Could not submit seller application." });
  }
});

// Admin-only application list. Applicant details are never public.
router.get("/applications", requireAdmin, async (req, res) => {
  try {
    const applications = await SellerApplication.find().select("-__v").sort({ createdAt: -1 }).lean();
    res.json({ success: true, count: applications.length, applications });
  } catch (err) {
    console.error("Seller application list error:", err.message);
    res.status(500).json({ success: false, message: "Could not load seller applications." });
  }
});

// Approval creates a pending seller account and a one-time activation token.
// Admin must deliver this token to the approved seller through a trusted channel.
router.patch("/applications/:id/status", requireAdmin, async (req, res) => {
  const { id } = req.params;
  if (!/^[a-f\d]{24}$/i.test(id)) return res.status(400).json({ success: false, message: "Invalid application ID." });
  const status = String(req.body?.status || "");
  if (!["approved", "rejected"].includes(status)) return res.status(400).json({ success: false, message: "Status must be approved or rejected." });

  try {
    const application = await SellerApplication.findById(id);
    if (!application) return res.status(404).json({ success: false, message: "Seller application not found." });

    let activationToken = null;
    if (status === "approved") {
      let seller = await Seller.findOne({ applicationId: application._id }).select("+activationTokenHash +passwordHash");
      if (!seller) {
        const existingEmail = await Seller.findOne({ email: application.email }).select("_id");
        if (existingEmail) return res.status(409).json({ success: false, message: "A seller account already exists for this email." });
        seller = new Seller({
          applicationId: application._id,
          businessName: application.businessName,
          ownerName: application.ownerName,
          email: application.email,
          phone: application.phone,
          status: "pending_activation",
        });
      }
      if (seller.status !== "active") {
        const activation = createActivationToken();
        seller.activationTokenHash = activation.tokenHash;
        seller.activationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        seller.status = "pending_activation";
        activationToken = activation.token;
        await seller.save();
      }
    } else {
      await Seller.updateOne({ applicationId: application._id }, { $set: { status: "suspended", activationTokenHash: null, activationExpiresAt: null } });
    }

    application.status = status;
    application.reviewedAt = new Date();
    await application.save();

    const response = {
      success: true,
      message: "Seller application " + status + ".",
      application: application.toObject(),
    };
    if (activationToken) {
      response.activationToken = activationToken;
      response.activationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      response.activationNotice = "Share this one-time token with the approved seller through a trusted private channel. It is shown only in this response.";
    }
    res.json(response);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ success: false, message: "Seller account already exists for this application." });
    console.error("Seller application review error:", err.message);
    res.status(500).json({ success: false, message: "Could not update seller application." });
  }
});

// Seller activates the approved account using the one-time admin-issued token.
router.post("/activate", async (req, res) => {
  const token = String(req.body?.token || "").trim();
  const password = String(req.body?.password || "");
  if (!/^[a-f\d]{64}$/i.test(token)) return res.status(400).json({ success: false, message: "A valid activation token is required." });
  if (password.length < 12 || password.length > 128) return res.status(400).json({ success: false, message: "Password must be 12 to 128 characters." });

  try {
    const tokenHash = hashToken(token);
    const seller = await Seller.findOne({ activationTokenHash: tokenHash, status: "pending_activation", activationExpiresAt: { $gt: new Date() } }).select("+activationTokenHash +passwordHash");
    if (!seller || !sameHash(seller.activationTokenHash, tokenHash)) {
      return res.status(400).json({ success: false, message: "Activation token is invalid or expired. Contact KARVIO support." });
    }
    seller.passwordHash = await hashPassword(password);
    seller.activationTokenHash = null;
    seller.activationExpiresAt = null;
    seller.status = "active";
    await seller.save();
    res.status(200).json({ success: true, message: "Seller account activated. You can now log in." });
  } catch (err) {
    console.error("Seller activation error:", err.message);
    res.status(500).json({ success: false, message: "Could not activate seller account." });
  }
});

// Seller login. Attempts are throttled per IP in this process.
router.post("/login", async (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const attempts = getAttemptState(ip);
  if (attempts.count >= MAX_LOGIN_ATTEMPTS) {
    return res.status(429).json({ success: false, message: "Too many login attempts. Try again in 15 minutes." });
  }
  attempts.count += 1;

  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 1 || password.length > 128) {
    return res.status(400).json({ success: false, message: "Enter a valid email and password." });
  }

  try {
    const seller = await Seller.findOne({ email }).select("+passwordHash");
    const valid = seller && seller.status === "active" && await verifyPassword(password, seller.passwordHash);
    if (!valid) return res.status(401).json({ success: false, message: "Email or password is incorrect, or the account is not active." });
    loginAttempts.delete(ip);
    let accessToken;
    try { accessToken = signAccessToken(seller._id); }
    catch (error) {
      console.error("Seller JWT configuration error:", error.message);
      return res.status(503).json({ success: false, message: "Seller authentication is not configured." });
    }
    res.json({
      success: true,
      accessToken,
      tokenType: "Bearer",
      expiresIn: 28800,
      seller: { id: seller._id, businessName: seller.businessName, ownerName: seller.ownerName, email: seller.email },
    });
  } catch (err) {
    console.error("Seller login error:", err.message);
    res.status(500).json({ success: false, message: "Could not log in." });
  }
});

// Authenticated seller profile.
router.get("/me", requireSeller, (req, res) => {
  res.json({ success: true, seller: req.seller });
});

module.exports = router;
