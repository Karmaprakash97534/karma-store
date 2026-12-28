const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Order = require("../models/Order");
const SellerApplication = require("../models/SellerApplication");
const Seller = require("../models/Seller");
const SellerLedger = require("../models/SellerLedger");
const SellerPayoutRequest = require("../models/SellerPayoutRequest");
const requireSeller = require("../middleware/requireSeller");
const {
  hashPassword,
  verifyPassword,
  signAccessToken,
  createActivationToken,
  buildActivationFilter,
  buildActivationUpdate,
} = require("../utils/sellerAuth");
const { createRateLimitKey, consumeRateLimit, clearRateLimit } = require("../utils/sellerRateLimit");

const router = express.Router();
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 10;
const MAX_ACTIVATION_ATTEMPTS = 5;

const requireAdmin = require("../middleware/requireAdmin");


function paiseToRupees(value) {
  return Math.round(Number(value || 0)) / 100;
}

// Admin confirms physical COD collection only after every allocated seller item is delivered.
// Ledger credits and wallet counters are committed together and protected against duplicate confirmation.
router.post("/admin/orders/:orderId/confirm-cod", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.orderId)) {
    return res.status(400).json({ success: false, message: "Invalid order ID." });
  }
  const session = await mongoose.startSession();
  let ledgerEntries = [];
  try {
    await session.withTransaction(async () => {
      const order = await Order.findOne({
        _id: req.params.orderId,
        codCollectedAt: null,
        status: { $ne: "Cancelled" },
      }).session(session).lean();
      if (!order) {
        const error = new Error("COD_ALREADY_CONFIRMED_OR_ORDER_MISSING");
        error.code = "COD_ALREADY_CONFIRMED_OR_ORDER_MISSING";
        throw error;
      }

      const sellerItems = order.items.filter((item) => item.sellerId);
      if (!sellerItems.length || sellerItems.some((item) => (item.fulfillmentStatus || "Pending") !== "Delivered")) {
        const error = new Error("SELLER_ITEMS_NOT_DELIVERED");
        error.code = "SELLER_ITEMS_NOT_DELIVERED";
        throw error;
      }

      const grouped = new Map();
      for (const item of sellerItems) {
        if (!Number.isInteger(item.commissionRateBps)) {
          const error = new Error("COMMISSION_POLICY_MISSING");
          error.code = "COMMISSION_POLICY_MISSING";
          throw error;
        }
        const sellerId = String(item.sellerId);
        const grossAmountPaise = Math.round(item.price * item.quantity * 100);
        const commissionAmountPaise = Math.round(grossAmountPaise * item.commissionRateBps / 10000);
        const current = grouped.get(sellerId) || {
          sellerId: item.sellerId,
          grossAmountPaise: 0,
          commissionAmountPaise: 0,
          commissionRateSnapshots: [],
        };
        current.grossAmountPaise += grossAmountPaise;
        current.commissionAmountPaise += commissionAmountPaise;
        current.commissionRateSnapshots.push(item.commissionRateBps);
        grouped.set(sellerId, current);
      }

      const claimed = await Order.findOneAndUpdate(
        { _id: order._id, codCollectedAt: null },
        { $set: { codCollectedAt: new Date(), codCollectedByAdminId: String(req.admin.id) } },
        { new: true, session }
      );
      if (!claimed) {
        const error = new Error("COD_CONFIRMATION_CONFLICT");
        error.code = "COD_CONFIRMATION_CONFLICT";
        throw error;
      }

      ledgerEntries = [...grouped.values()].map((entry) => ({
        ...entry,
        orderId: order._id,
        entryType: "COD_COLLECTION",
        netAmountPaise: entry.grossAmountPaise - entry.commissionAmountPaise,
        confirmedByAdminId: String(req.admin.id),
      }));
      await SellerLedger.insertMany(ledgerEntries, { session, ordered: true });
      for (const entry of ledgerEntries) {
        const updatedSeller = await Seller.updateOne(
          { _id: entry.sellerId, status: "active" },
          { $inc: { walletCreditedPaise: entry.netAmountPaise } },
          { session }
        );
        if (updatedSeller.modifiedCount !== 1) {
          const error = new Error("SELLER_WALLET_ACCOUNT_MISSING");
          error.code = "SELLER_WALLET_ACCOUNT_MISSING";
          throw error;
        }
      }
    });
    res.json({
      success: true,
      message: "COD collection confirmed. Seller ledger credits are now available for payout requests.",
      entries: ledgerEntries.map((entry) => ({
        sellerId: entry.sellerId,
        grossAmount: paiseToRupees(entry.grossAmountPaise),
        commissionAmount: paiseToRupees(entry.commissionAmountPaise),
        netAmount: paiseToRupees(entry.netAmountPaise),
      })),
    });
  } catch (error) {
    if (["COD_ALREADY_CONFIRMED_OR_ORDER_MISSING", "COD_CONFIRMATION_CONFLICT"].includes(error.code)) {
      return res.status(409).json({ success: false, message: "COD collection was already confirmed or the order is unavailable." });
    }
    if (error.code === "SELLER_ITEMS_NOT_DELIVERED") {
      return res.status(409).json({ success: false, message: "All seller-allocated items must be delivered before COD collection confirmation." });
    }
    if (error.code === "COMMISSION_POLICY_MISSING") {
      return res.status(409).json({ success: false, message: "A seller commission snapshot is missing. Resolve this order manually before confirming collection." });
    }
    console.error("COD collection confirmation error:", error.message);
    res.status(500).json({ success: false, message: "COD collection could not be confirmed." });
  } finally {
    await session.endSession();
  }
});

router.get("/admin/payouts", requireAdmin, async (req, res) => {
  try {
    const status = String(req.query.status || "");
    const filter = ["Requested", "Approved", "Rejected", "Paid"].includes(status) ? { status } : {};
    const payouts = await SellerPayoutRequest.find(filter)
      .populate("sellerId", "businessName ownerName email")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    res.json({ success: true, count: payouts.length, payouts: payouts.map((payout) => ({
      ...payout,
      amount: paiseToRupees(payout.amountPaise),
    })) });
  } catch (error) {
    console.error("Admin payout list error:", error.message);
    res.status(500).json({ success: false, message: "Payout requests could not be loaded." });
  }
});

router.patch("/admin/payouts/:id", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid payout request ID." });
  }
  const nextStatus = String(req.body?.status || "");
  const adminNote = String(req.body?.adminNote || "").trim().slice(0, 300);
  const paymentReference = String(req.body?.paymentReference || "").trim();
  if (!["Approved", "Rejected", "Paid"].includes(nextStatus)) {
    return res.status(400).json({ success: false, message: "Payout status must be Approved, Rejected or Paid." });
  }
  if (nextStatus === "Paid" && (!paymentReference || paymentReference.length > 120)) {
    return res.status(400).json({ success: false, message: "A valid external payment reference is required before marking a payout paid." });
  }

  const session = await mongoose.startSession();
  let payout;
  try {
    await session.withTransaction(async () => {
      const current = await SellerPayoutRequest.findById(req.params.id).session(session);
      if (!current) {
        const error = new Error("PAYOUT_NOT_FOUND"); error.code = "PAYOUT_NOT_FOUND"; throw error;
      }
      const valid = (current.status === "Requested" && ["Approved", "Rejected"].includes(nextStatus)) ||
        (current.status === "Approved" && nextStatus === "Paid");
      if (!valid) {
        const error = new Error("PAYOUT_TRANSITION_INVALID"); error.code = "PAYOUT_TRANSITION_INVALID"; throw error;
      }

      const updated = await SellerPayoutRequest.findOneAndUpdate(
        { _id: current._id, status: current.status },
        { $set: {
          status: nextStatus,
          adminNote,
          reviewedByAdminId: String(req.admin.id),
          ...(nextStatus === "Paid" ? { paymentReference, paidAt: new Date() } : {}),
        } },
        { new: true, session, runValidators: true }
      );
      if (!updated) {
        const error = new Error("PAYOUT_CONFLICT"); error.code = "PAYOUT_CONFLICT"; throw error;
      }
      if (nextStatus === "Rejected") {
        const sellerUpdate = await Seller.updateOne(
          { _id: current.sellerId, walletReservedPaise: { $gte: current.amountPaise } },
          { $inc: { walletReservedPaise: -current.amountPaise } },
          { session }
        );
        if (sellerUpdate.modifiedCount !== 1) {
          const error = new Error("WALLET_RESERVE_MISMATCH"); error.code = "WALLET_RESERVE_MISMATCH"; throw error;
        }
      }
      if (nextStatus === "Paid") {
        await Seller.updateOne(
          { _id: current.sellerId },
          { $inc: { walletPaidPaise: current.amountPaise } },
          { session }
        );
      }
      payout = updated;
    });
    res.json({ success: true, message: `Payout request ${nextStatus.toLowerCase()}.`, payout: {
      ...payout.toObject(), amount: paiseToRupees(payout.amountPaise),
    } });
  } catch (error) {
    if (error.code === "PAYOUT_NOT_FOUND") return res.status(404).json({ success: false, message: "Payout request not found." });
    if (["PAYOUT_TRANSITION_INVALID", "PAYOUT_CONFLICT"].includes(error.code)) return res.status(409).json({ success: false, message: "Invalid or outdated payout status transition." });
    console.error("Admin payout update error:", error.message);
    res.status(500).json({ success: false, message: "Payout request could not be updated." });
  } finally {
    await session.endSession();
  }
});

// Admin-only commission policy controls. Rates are stored as basis points to
// avoid floating-point drift. No default rate is applied to existing sellers.
router.get("/admin/accounts", requireAdmin, async (req, res) => {
  try {
    const sellers = await Seller.find({ status: "active" })
      .select("businessName ownerName email status commissionRateBps createdAt")
      .sort({ businessName: 1 })
      .lean();
    res.json({
      success: true,
      count: sellers.length,
      sellers: sellers.map((seller) => ({
        ...seller,
        commissionRatePercent: Number.isInteger(seller.commissionRateBps)
          ? seller.commissionRateBps / 100
          : null,
      })),
    });
  } catch (error) {
    console.error("Admin seller accounts error:", error.message);
    res.status(500).json({ success: false, message: "Seller accounts could not be loaded." });
  }
});

router.patch("/admin/:id/commission", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid seller ID." });
  }
  const percent = Number(req.body?.commissionRatePercent);
  if (
    !Number.isFinite(percent) ||
    percent < 0 ||
    percent > 100 ||
    Math.round(percent * 100) !== percent * 100
  ) {
    return res.status(400).json({ success: false, message: "Commission must be between 0 and 100%, with at most two decimal places." });
  }

  try {
    const seller = await Seller.findOneAndUpdate(
      { _id: req.params.id, status: "active" },
      { $set: { commissionRateBps: Math.round(percent * 100) } },
      { new: true, runValidators: true }
    ).select("businessName ownerName email status commissionRateBps");
    if (!seller) return res.status(404).json({ success: false, message: "Active seller account not found." });
    res.json({
      success: true,
      message: "Seller commission policy saved.",
      seller: { ...seller.toObject(), commissionRatePercent: seller.commissionRateBps / 100 },
    });
  } catch (error) {
    console.error("Admin commission update error:", error.message);
    res.status(500).json({ success: false, message: "Commission policy could not be saved." });
  }
});


async function checkSellerRateLimit(req, res, bucket, limit, message) {
  const key = createRateLimitKey(bucket, req.ip || req.socket.remoteAddress || "unknown");
  try {
    const result = await consumeRateLimit({
      collection: mongoose.connection.collection("seller_rate_limits"),
      key,
      limit,
      windowMs: RATE_LIMIT_WINDOW_MS,
    });
    if (!result.allowed) {
      res.set("Retry-After", String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
      res.status(429).json({ success: false, message });
      return null;
    }
    return key;
  } catch (error) {
    console.error("Seller rate-limit storage error:", error.message);
    res.status(503).json({ success: false, message: "Seller authentication protection is temporarily unavailable. Try again shortly." });
    return null;
  }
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
    let activationExpiresAt = null;
    if (status === "approved") {
      const now = new Date();
      const activation = createActivationToken();
      activationExpiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      let seller;

      // Atomically issue a token only when no usable activation token exists.
      // A concurrent approval that loses the race reads the winning seller and
      // cannot return its own token because its hash was never persisted.
      try {
        seller = await Seller.findOneAndUpdate(
          {
            applicationId: application._id,
            $or: [
              { status: "suspended" },
              {
                status: "pending_activation",
                $or: [
                  { activationTokenHash: null },
                  { activationTokenHash: { $exists: false } },
                  { activationExpiresAt: { $lte: now } },
                ],
              },
            ],
          },
          {
            $set: {
              businessName: application.businessName,
              ownerName: application.ownerName,
              email: application.email,
              phone: application.phone,
              status: "pending_activation",
              activationTokenHash: activation.tokenHash,
              activationExpiresAt,
            },
            $setOnInsert: { applicationId: application._id },
          },
          { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
        ).select("+activationTokenHash");
      } catch (error) {
        if (error.code !== 11000) throw error;
        // A parallel approval may have inserted the unique application/email.
        seller = await Seller.findOne({ applicationId: application._id }).select("+activationTokenHash");
        if (!seller) {
          const existingEmail = await Seller.findOne({ email: application.email }).select("_id");
          if (existingEmail) return res.status(409).json({ success: false, message: "A seller account already exists for this email." });
          throw error;
        }
      }

      if (seller && seller.status === "pending_activation" && seller.activationTokenHash === activation.tokenHash) {
        activationToken = activation.token;
      }
    } else {
      await Seller.updateOne(
        { applicationId: application._id },
        { $set: { status: "suspended", activationTokenHash: null, activationExpiresAt: null } }
      );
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
      response.activationExpiresAt = activationExpiresAt;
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

  const rateLimitKey = await checkSellerRateLimit(
    req, res, "seller-activation", MAX_ACTIVATION_ATTEMPTS,
    "Too many activation attempts. Try again in 15 minutes."
  );
  if (!rateLimitKey) return;

  try {
    const passwordHash = await hashPassword(password);

    // Consume the one-time token atomically. A read-then-save sequence allows
    // two concurrent requests to activate the same account; this conditional
    // update guarantees that only one request can move pending_activation to active.
    const seller = await Seller.findOneAndUpdate(
      buildActivationFilter(token, new Date()),
      buildActivationUpdate(passwordHash),
      { new: true, runValidators: true }
    );

    if (!seller) {
      return res.status(400).json({ success: false, message: "Activation token is invalid, expired, or already used. Contact KARVIO support." });
    }

    try {
      await clearRateLimit({ collection: mongoose.connection.collection("seller_rate_limits"), key: rateLimitKey });
    } catch (rateLimitError) {
      console.error("Could not clear seller activation rate limit:", rateLimitError.message);
    }
    res.status(200).json({ success: true, message: "Seller account activated. You can now log in." });
  } catch (err) {
    console.error("Seller activation error:", err.message);
    res.status(500).json({ success: false, message: "Could not activate seller account." });
  }
});

// Seller login. Attempts are throttled per client IP across backend instances.
router.post("/login", async (req, res) => {
  const rateLimitKey = await checkSellerRateLimit(
    req, res, "seller-login", MAX_LOGIN_ATTEMPTS,
    "Too many login attempts. Try again in 15 minutes."
  );
  if (!rateLimitKey) return;

  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 1 || password.length > 128) {
    return res.status(400).json({ success: false, message: "Enter a valid email and password." });
  }

  try {
    const seller = await Seller.findOne({ email }).select("+passwordHash");
    const valid = seller && seller.status === "active" && await verifyPassword(password, seller.passwordHash);
    if (!valid) return res.status(401).json({ success: false, message: "Email or password is incorrect, or the account is not active." });
    try {
      await clearRateLimit({ collection: mongoose.connection.collection("seller_rate_limits"), key: rateLimitKey });
    } catch (rateLimitError) {
      console.error("Could not clear seller login rate limit:", rateLimitError.message);
    }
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


function validateSellerProduct(body) {
  const name = String(body.name || "").trim();
  const category = String(body.category || "").trim();
  const description = String(body.description || "").trim();
  const price = Number(body.price);
  const stock = Number(body.stock);
  const image = String(body.image || "").trim();
  const sizes = Array.isArray(body.sizes)
    ? body.sizes.map((size) => String(size).trim()).filter(Boolean)
    : String(body.sizes || "").split(",").map((size) => size.trim()).filter(Boolean);
  if (!name || name.length > 120) return { error: "Product name is required (maximum 120 characters)." };
  if (!category || category.length > 60) return { error: "A valid category is required (maximum 60 characters)." };
  if (description.length > 2000) return { error: "Description is too long (maximum 2,000 characters)." };
  if (!Number.isFinite(price) || price < 0 || price > 10000000) return { error: "Enter a valid product price." };
  if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) return { error: "Stock must be a whole number from 0 to 1,000,000." };
  if (image) {
    try {
      const parsed = new URL(image);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("invalid");
    } catch {
      return { error: "Product image must be a valid HTTP or HTTPS URL." };
    }
  }
  if (sizes.length > 30 || sizes.some((size) => size.length > 20)) return { error: "Please check the product sizes." };
  const slug = name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { value: { name, slug, category, description, price, stock, image, sizes: sizes.length ? sizes : ["One Size"] } };
}

// Seller inventory is always scoped by the authenticated seller ID.
// New listings stay inactive until an admin reviews and publishes them.
router.get("/me/products", requireSeller, async (req, res, next) => {
  try {
    const products = await Product.find({ sellerId: req.seller._id }).sort({ updatedAt: -1 }).lean();
    res.json({ success: true, count: products.length, products });
  } catch (error) { next(error); }
});

router.post("/me/products", requireSeller, async (req, res) => {
  const validation = validateSellerProduct(req.body || {});
  if (validation.error) return res.status(400).json({ success: false, message: validation.error });
  try {
    const baseSlug = validation.value.slug || "seller-product";
    let slug = baseSlug;
    let suffix = 2;
    while (await Product.exists({ slug })) slug = baseSlug + "-" + suffix++;
    const product = await Product.create({
      ...validation.value,
      slug,
      sellerId: req.seller._id,
      active: false,
    });
    res.status(201).json({ success: true, message: "Product submitted for admin review. It is not visible in the store yet.", product });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: "A product with this name already exists. Try another name." });
    console.error("Seller product create error:", error.message);
    res.status(500).json({ success: false, message: "Product could not be submitted." });
  }
});

router.patch("/me/products/:id", requireSeller, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid product ID." });
  const validation = validateSellerProduct(req.body || {});
  if (validation.error) return res.status(400).json({ success: false, message: validation.error });
  try {
    const product = await Product.findOne({ _id: req.params.id, sellerId: req.seller._id });
    if (!product) return res.status(404).json({ success: false, message: "Product not found in your seller account." });
    const baseSlug = validation.value.slug || "seller-product";
    let slug = baseSlug;
    let suffix = 2;
    while (await Product.exists({ slug, _id: { $ne: product._id } })) slug = baseSlug + "-" + suffix++;
    Object.assign(product, validation.value, { slug, active: false });
    await product.save();
    res.json({ success: true, message: "Product details updated and sent for admin review. The listing stays hidden until KARVIO approves it again.", product });
  } catch (error) {
    console.error("Seller product update error:", error.message);
    res.status(500).json({ success: false, message: "Product could not be updated." });
  }
});

router.delete("/me/products/:id", requireSeller, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid product ID." });
  try {
    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, sellerId: req.seller._id },
      { active: false },
      { new: true }
    );
    if (!product) return res.status(404).json({ success: false, message: "Product not found in your seller account." });
    res.json({ success: true, message: "Product hidden from the storefront.", product });
  } catch (error) {
    console.error("Seller product archive error:", error.message);
    res.status(500).json({ success: false, message: "Product could not be archived." });
  }
});


router.get("/me/wallet", requireSeller, async (req, res) => {
  try {
    const seller = await Seller.findById(req.seller._id)
      .select("walletCreditedPaise walletReservedPaise walletPaidPaise")
      .lean();
    const payouts = await SellerPayoutRequest.find({ sellerId: req.seller._id })
      .sort({ createdAt: -1 }).limit(50).lean();
    const ledger = await SellerLedger.find({ sellerId: req.seller._id })
      .sort({ createdAt: -1 }).limit(100).lean();
    const credited = seller?.walletCreditedPaise || 0;
    const reserved = seller?.walletReservedPaise || 0;
    res.json({
      success: true,
      wallet: {
        currency: "INR",
        credited: paiseToRupees(credited),
        reservedForPayouts: paiseToRupees(reserved),
        available: paiseToRupees(Math.max(0, credited - reserved)),
        paidOut: paiseToRupees(seller?.walletPaidPaise || 0),
      },
      payouts: payouts.map((payout) => ({ ...payout, amount: paiseToRupees(payout.amountPaise) })),
      ledger: ledger.map((entry) => ({
        ...entry,
        grossAmount: paiseToRupees(entry.grossAmountPaise),
        commissionAmount: paiseToRupees(entry.commissionAmountPaise),
        netAmount: paiseToRupees(entry.netAmountPaise),
      })),
      note: "Wallet credits appear only after admin confirms COD collection. A paid status requires an external payment reference; this API does not transfer money.",
    });
  } catch (error) {
    console.error("Seller wallet fetch error:", error.message);
    res.status(500).json({ success: false, message: "Seller wallet could not be loaded." });
  }
});

router.post("/me/payouts", requireSeller, async (req, res) => {
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) !== amount * 100) {
    return res.status(400).json({ success: false, message: "Payout amount must be greater than zero with at most two decimal places." });
  }
  const amountPaise = Math.round(amount * 100);
  const sellerNote = String(req.body?.sellerNote || "").trim().slice(0, 300);
  const session = await mongoose.startSession();
  let payout;
  try {
    await session.withTransaction(async () => {
      const reservedSeller = await Seller.findOneAndUpdate(
        {
          _id: req.seller._id,
          status: "active",
          $expr: {
            $gte: [
              { $subtract: [{ $ifNull: ["$walletCreditedPaise", 0] }, { $ifNull: ["$walletReservedPaise", 0] }] },
              amountPaise,
            ],
          },
        },
        { $inc: { walletReservedPaise: amountPaise } },
        { new: true, session }
      );
      if (!reservedSeller) {
        const error = new Error("INSUFFICIENT_AVAILABLE_BALANCE");
        error.code = "INSUFFICIENT_AVAILABLE_BALANCE";
        throw error;
      }
      [payout] = await SellerPayoutRequest.create([{
        sellerId: req.seller._id,
        amountPaise,
        sellerNote,
        status: "Requested",
      }], { session });
    });
    res.status(201).json({
      success: true,
      message: "Payout request submitted. Funds are reserved pending admin review.",
      payout: { ...payout.toObject(), amount: paiseToRupees(payout.amountPaise) },
    });
  } catch (error) {
    if (error.code === "INSUFFICIENT_AVAILABLE_BALANCE") {
      return res.status(409).json({ success: false, message: "Insufficient available wallet balance." });
    }
    console.error("Seller payout request error:", error.message);
    res.status(500).json({ success: false, message: "Payout request could not be submitted." });
  } finally {
    await session.endSession();
  }
});

// Seller sales summary. Amounts are gross item sales; platform commission and settlement
// are intentionally excluded until an admin-approved commission policy exists.
router.get("/me/summary", requireSeller, async (req, res) => {
  try {
    const [summary] = await Order.aggregate([
      { $match: { "items.sellerId": req.seller._id, status: { $ne: "Cancelled" } } },
      { $unwind: "$items" },
      { $match: { "items.sellerId": req.seller._id } },
      {
        $group: {
          _id: null,
          grossSales: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
          deliveredSales: {
            $sum: {
              $cond: [
                { $eq: [{ $ifNull: ["$items.fulfillmentStatus", "Pending"] }, "Delivered"] },
                { $multiply: ["$items.price", "$items.quantity"] },
                0,
              ],
            },
          },
          estimatedCommission: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: [{ $ifNull: ["$items.fulfillmentStatus", "Pending"] }, "Delivered"] },
                    { $isNumber: "$items.commissionRateBps" },
                  ],
                },
                {
                  $divide: [
                    { $multiply: ["$items.price", "$items.quantity", "$items.commissionRateBps"] },
                    10000,
                  ],
                },
                0,
              ],
            },
          },
          unconfiguredCommissionSales: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: [{ $ifNull: ["$items.fulfillmentStatus", "Pending"] }, "Delivered"] },
                    { $eq: [{ $ifNull: ["$items.commissionRateBps", null] }, null] },
                  ],
                },
                { $multiply: ["$items.price", "$items.quantity"] },
                0,
              ],
            },
          },
          unitsSold: { $sum: "$items.quantity" },
          activeOrderIds: {
            $addToSet: {
              $cond: [
                { $ne: [{ $ifNull: ["$items.fulfillmentStatus", "Pending"] }, "Delivered"] },
                "$_id",
                null,
              ],
            },
          },
        },
      },
      {
        $project: {
          _id: 0,
          grossSales: 1,
          deliveredSales: 1,
          estimatedCommission: { $round: ["$estimatedCommission", 2] },
          unconfiguredCommissionSales: 1,
          unitsSold: 1,
          activeOrders: { $size: { $filter: { input: "$activeOrderIds", as: "orderId", cond: { $ne: ["$$orderId", null] } } } },
        },
      },
    ]);

    const seller = await Seller.findById(req.seller._id).select("commissionRateBps").lean();
    const metrics = summary || {
      grossSales: 0,
      deliveredSales: 0,
      estimatedCommission: 0,
      unconfiguredCommissionSales: 0,
      unitsSold: 0,
      activeOrders: 0,
    };
    const commissionRateBps = Number.isInteger(seller?.commissionRateBps)
      ? seller.commissionRateBps
      : null;
    const estimatedAfterCommission = metrics.unconfiguredCommissionSales > 0
      ? null
      : Math.round((metrics.deliveredSales - metrics.estimatedCommission) * 100) / 100;

    res.json({
      success: true,
      summary: {
        ...metrics,
        commissionRateBps,
        commissionRatePercent: commissionRateBps === null ? null : commissionRateBps / 100,
        estimatedAfterCommission,
      },
      note: "Commission estimates use the rate snapshot saved at checkout and apply only to delivered items. Unconfigured legacy sales, fees, taxes, refunds and payment reconciliation are excluded from payable settlement.",
    });
  } catch (error) {
    console.error("Seller summary error:", error.message);
    res.status(500).json({ success: false, message: "Seller sales summary could not be loaded." });
  }
});

// Seller order inbox. Only order lines allocated to the authenticated seller are returned.
router.get("/me/orders", requireSeller, async (req, res) => {
  try {
    const orders = await Order.find({ "items.sellerId": req.seller._id })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const sellerOrders = orders.map((order) => ({
      _id: order._id,
      createdAt: order.createdAt,
      customer: order.customer,
      paymentMethod: order.paymentMethod,
      items: order.items.filter((item) => String(item.sellerId) === String(req.seller._id)),
    }));

    res.json({ success: true, count: sellerOrders.length, orders: sellerOrders });
  } catch (error) {
    console.error("Seller orders fetch error:", error.message);
    res.status(500).json({ success: false, message: "Seller orders could not be loaded." });
  }
});

// Sellers may advance only their own order lines through the fulfillment workflow.
router.patch("/me/orders/:id/status", requireSeller, async (req, res) => {
  const { id } = req.params;
  const nextStatus = String(req.body?.status || "");
  const transitions = {
    Pending: "Processing",
    Processing: "Shipped",
    Shipped: "Delivered",
  };

  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ success: false, message: "Invalid order ID." });
  }
  if (!["Processing", "Shipped", "Delivered"].includes(nextStatus)) {
    return res.status(400).json({ success: false, message: "Invalid seller fulfillment status." });
  }

  try {
    const order = await Order.findOne({
      _id: id,
      items: { $elemMatch: { sellerId: req.seller._id } },
    }).lean();
    if (!order) return res.status(404).json({ success: false, message: "Order not found for this seller." });

    const sellerItems = order.items.filter(
      (item) => String(item.sellerId) === String(req.seller._id)
    );
    const currentStatuses = [...new Set(sellerItems.map((item) => item.fulfillmentStatus || "Pending"))];
    if (currentStatuses.length !== 1 || transitions[currentStatuses[0]] !== nextStatus) {
      return res.status(409).json({ success: false, message: "Invalid or outdated fulfillment transition. Refresh seller orders and try again." });
    }

    const currentStatus = currentStatuses[0];
    const result = await Order.updateOne(
      {
        _id: id,
        items: { $elemMatch: { sellerId: req.seller._id, fulfillmentStatus: currentStatus } },
      },
      { $set: { "items.$[sellerItem].fulfillmentStatus": nextStatus } },
      {
        arrayFilters: [
          { "sellerItem.sellerId": req.seller._id, "sellerItem.fulfillmentStatus": currentStatus },
        ],
      }
    );

    if (result.modifiedCount !== 1) {
      return res.status(409).json({ success: false, message: "Order changed concurrently. Refresh seller orders and try again." });
    }

    res.json({ success: true, message: "Seller fulfillment status updated.", status: nextStatus });
  } catch (error) {
    console.error("Seller order status update error:", error.message);
    res.status(500).json({ success: false, message: "Seller order status could not be updated." });
  }
});

module.exports = router;
