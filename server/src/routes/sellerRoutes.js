const crypto = require("crypto");
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const { isPlaceholderProductImageUrl } = require("../utils/productImageUrl");
const Order = require("../models/Order");
const SellerApplication = require("../models/SellerApplication");
const Seller = require("../models/Seller");
const SellerLedger = require("../models/SellerLedger");
const SellerPayoutRequest = require("../models/SellerPayoutRequest");
const { calculateCommissionPaise } = require("../utils/sellerCommissionPolicy");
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
  try {
    const order = await Order.findOne({
      _id: req.params.orderId,
      status: { $ne: "Cancelled" },
    }).lean();
    if (!order) return res.status(404).json({ success: false, message: "Order not found or cancelled." });
    if (order.codCollectedAt) {
      return res.status(409).json({ success: false, message: "COD collection was already confirmed." });
    }
    if (order.paymentMethod !== "COD") {
      return res.status(409).json({ success: false, message: "Only COD orders can use manual COD collection confirmation." });
    }
    if (order.status !== "Delivered") {
      return res.status(409).json({ success: false, message: "Admin must mark the complete order Delivered before confirming COD collection." });
    }

    const sellerItems = order.items.filter((item) => item.sellerId);
    if (!sellerItems.length || sellerItems.some((item) => (item.fulfillmentStatus || "Pending") !== "Delivered")) {
      return res.status(409).json({ success: false, message: "All seller-allocated items must be delivered before COD collection confirmation." });
    }

    const grouped = new Map();
    for (const item of sellerItems) {
      if (!Number.isInteger(item.commissionRateBps)) {
        return res.status(409).json({ success: false, message: "A seller commission snapshot is missing. Resolve this order manually before confirming collection." });
      }
      const sellerId = String(item.sellerId);
      const unitPricePaise = Math.round(Number(item.price) * 100);
      if (!Number.isSafeInteger(unitPricePaise) || unitPricePaise < 0 ||
          !Number.isSafeInteger(unitPricePaise * item.quantity)) {
        return res.status(409).json({ success: false, message: "Order amount is outside supported ledger limits." });
      }
      const grossAmountPaise = unitPricePaise * item.quantity;
      const commissionAmountPaise = calculateCommissionPaise(grossAmountPaise, item.commissionRateBps);
      const current = grouped.get(sellerId) || {
        sellerId: item.sellerId,
        grossAmountPaise: 0,
        commissionAmountPaise: 0,
        commissionRateSnapshots: [],
        commissionPolicyVersionSnapshots: [],
      };
      current.grossAmountPaise += grossAmountPaise;
      current.commissionAmountPaise += commissionAmountPaise;
      current.commissionRateSnapshots.push(item.commissionRateBps);
      current.commissionPolicyVersionSnapshots.push(Number.isInteger(item.commissionPolicyVersion) ? item.commissionPolicyVersion : 0);
      grouped.set(sellerId, current);
    }

    // Each ledger key is unique by seller + order + event. If a request is retried
    // after a partial failure, existing credits are reused rather than duplicated.
    const entries = [];
    for (const entry of grouped.values()) {
      const ledgerEntry = {
        ...entry,
        orderId: order._id,
        entryType: "COD_COLLECTION",
        netAmountPaise: entry.grossAmountPaise - entry.commissionAmountPaise,
        confirmedByAdminId: String(req.admin.id),
      };
      try {
        await SellerLedger.updateOne(
          { sellerId: entry.sellerId, orderId: order._id, entryType: "COD_COLLECTION" },
          { $setOnInsert: ledgerEntry },
          { upsert: true, runValidators: true }
        );
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
      const saved = await SellerLedger.findOne({
        sellerId: entry.sellerId, orderId: order._id, entryType: "COD_COLLECTION",
      }).lean();
      if (!saved) throw new Error("Seller COD ledger entry could not be confirmed.");
      entries.push(saved);
    }

    const marked = await Order.updateOne(
      { _id: order._id, codCollectedAt: null, status: { $ne: "Cancelled" } },
      { $set: { codCollectedAt: new Date(), codCollectedByAdminId: String(req.admin.id) } }
    );
    if (marked.modifiedCount !== 1) {
      const current = await Order.findById(order._id).select("codCollectedAt").lean();
      if (!current?.codCollectedAt) {
        return res.status(409).json({ success: false, message: "Order changed during COD confirmation. Refresh and retry." });
      }
    }

    res.json({
      success: true,
      message: "COD collection confirmed. Seller ledger credits are now available for payout requests.",
      entries: entries.map((entry) => ({
        sellerId: entry.sellerId,
        grossAmount: paiseToRupees(entry.grossAmountPaise),
        commissionAmount: paiseToRupees(entry.commissionAmountPaise),
        netAmount: paiseToRupees(entry.netAmountPaise),
      })),
    });
  } catch (error) {
    console.error("COD collection confirmation error:", error.message);
    res.status(500).json({ success: false, message: "COD collection could not be confirmed." });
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
  try {
    const current = await SellerPayoutRequest.findById(req.params.id);
    if (!current) return res.status(404).json({ success: false, message: "Payout request not found." });
    const valid = (current.status === "Requested" && ["Approved", "Rejected"].includes(nextStatus)) ||
      (current.status === "Approved" && nextStatus === "Paid");
    if (!valid) return res.status(409).json({ success: false, message: "Invalid or outdated payout status transition." });

    const payout = await SellerPayoutRequest.findOneAndUpdate(
      { _id: current._id, status: current.status },
      { $set: {
        status: nextStatus,
        adminNote,
        reviewedByAdminId: String(req.admin.id),
        ...(nextStatus === "Paid" ? { paymentReference, paidAt: new Date() } : {}),
      } },
      { new: true, runValidators: true }
    );
    if (!payout) return res.status(409).json({ success: false, message: "Payout request changed concurrently. Refresh and retry." });
    res.json({ success: true, message: `Payout request ${nextStatus.toLowerCase()}.`, payout: {
      ...payout.toObject(), amount: paiseToRupees(payout.amountPaise),
    } });
  } catch (error) {
    console.error("Admin payout update error:", error.message);
    res.status(500).json({ success: false, message: "Payout request could not be updated." });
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
  let commissionRateBps;
  try {
    const { percentToBasisPoints } = require("../utils/sellerCommissionPolicy");
    commissionRateBps = percentToBasisPoints(req.body?.commissionRatePercent);
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
  const changeReason = String(req.body?.changeReason || "").trim();
  if (changeReason.length > 300) {
    return res.status(400).json({ success: false, message: "Change reason must be 300 characters or fewer." });
  }

  const SellerCommissionPolicy = require("../models/SellerCommissionPolicy");
  const session = await mongoose.startSession();
  let savedSeller;
  let policy;
  try {
    await session.withTransaction(async () => {
      const seller = await Seller.findOne({ _id: req.params.id, status: "active" })
        .session(session);
      if (!seller) {
        const error = new Error("ACTIVE_SELLER_NOT_FOUND");
        error.code = "ACTIVE_SELLER_NOT_FOUND";
        throw error;
      }

      const latest = await SellerCommissionPolicy.findOne({ sellerId: seller._id })
        .sort({ version: -1 })
        .session(session)
        .lean();
      const version = (latest?.version || 0) + 1;
      const created = await SellerCommissionPolicy.create([{
        sellerId: seller._id,
        version,
        commissionRateBps,
        effectiveFrom: new Date(),
        createdByAdminId: String(req.admin.id),
        changeReason,
        currency: "INR",
      }], { session });
      policy = created[0];

      seller.commissionRateBps = commissionRateBps; // Legacy compatibility only; policy document is authoritative.
      await seller.save({ session });
      savedSeller = seller;
    });
    res.json({
      success: true,
      message: "A new immutable seller commission policy version has been created.",
      seller: {
        id: String(savedSeller._id),
        businessName: savedSeller.businessName,
        commissionRateBps,
        commissionRatePercent: commissionRateBps / 100,
      },
      policy: {
        version: policy.version,
        commissionRateBps: policy.commissionRateBps,
        commissionRatePercent: policy.commissionRateBps / 100,
        effectiveFrom: policy.effectiveFrom,
        currency: policy.currency,
      },
    });
  } catch (error) {
    if (error.code === "ACTIVE_SELLER_NOT_FOUND") {
      return res.status(404).json({ success: false, message: "Active seller account not found." });
    }
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: "A concurrent commission policy update occurred. Refresh and retry." });
    }
    console.error("Admin commission policy update error:", error.message);
    res.status(500).json({ success: false, message: "Commission policy could not be saved." });
  } finally {
    await session.endSession();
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
    res.status(503).json({ success: false, message: "Request protection is temporarily unavailable. Try again shortly." });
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

// Public seller application. Apply a per-IP limit before validation and database writes.
router.post("/applications", async (req, res) => {
  const rateLimitKey = await checkSellerRateLimit(
    req, res, "seller-application", 5,
    "Too many seller applications from this network. Try again in 15 minutes."
  );
  if (!rateLimitKey) return;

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
  const brand = String(body.brand || "").trim();
  const price = Number(body.price);
  const stock = Number(body.stock);
  const image = String(body.image || "").trim();
  const sizes = Array.isArray(body.sizes)
    ? body.sizes.map((size) => String(size).trim()).filter(Boolean)
    : String(body.sizes || "").split(",").map((size) => size.trim()).filter(Boolean);
  if (!name || name.length > 120) return { error: "Product name is required (maximum 120 characters)." };
  if (!category || category.length > 60) return { error: "A valid category is required (maximum 60 characters)." };
  if (description.length > 2000) return { error: "Description is too long (maximum 2,000 characters)." };
  if (brand.length > 80) return { error: "Brand name must be 80 characters or fewer." };
  if (!Number.isFinite(price) || price < 0 || price > 10000000) return { error: "Enter a valid product price." };
  if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) return { error: "Stock must be a whole number from 0 to 1,000,000." };
  if (image) {
    try {
      const parsed = new URL(image);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("invalid");
    } catch {
      return { error: "Product image must be a valid HTTP or HTTPS URL." };
    }
    if (isPlaceholderProductImageUrl(image)) {
      return { error: "Use a real product image URL; placeholder or demo image URLs are not allowed." };
    }
  }
  if (sizes.length > 30 || sizes.some((size) => size.length > 20)) return { error: "Please check the product sizes." };
  const slug = name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { value: { name, slug, category, brand, description, price, stock, image, sizes: sizes.length ? sizes : ["One Size"] } };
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
      approvalStatus: "pending",
      approvalNote: "",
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
    Object.assign(product, validation.value, { slug, active: false, approvalStatus: "pending", approvalNote: "" });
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


async function getSellerWalletTotals(sellerId) {
  const [ledgerRows, payoutRows] = await Promise.all([
    SellerLedger.aggregate([
      { $match: { sellerId: new mongoose.Types.ObjectId(String(sellerId)) } },
      { $lookup: { from: "orders", localField: "orderId", foreignField: "_id", as: "order" } },
      { $unwind: "$order" },
      { $match: { "order.codCollectedAt": { $ne: null } } },
      { $group: { _id: null, creditedPaise: { $sum: "$netAmountPaise" } } },
    ]),
    SellerPayoutRequest.aggregate([
      { $match: { sellerId: new mongoose.Types.ObjectId(String(sellerId)), status: { $in: ["Requested", "Approved", "Paid"] } } },
      { $group: { _id: null, reservedPaise: { $sum: "$amountPaise" } } },
    ]),
  ]);
  const paidRows = await SellerPayoutRequest.aggregate([
    { $match: { sellerId: new mongoose.Types.ObjectId(String(sellerId)), status: "Paid" } },
    { $group: { _id: null, paidPaise: { $sum: "$amountPaise" } } },
  ]);
  return {
    creditedPaise: ledgerRows[0]?.creditedPaise || 0,
    reservedPaise: payoutRows[0]?.reservedPaise || 0,
    paidPaise: paidRows[0]?.paidPaise || 0,
  };
}

router.get("/me/wallet", requireSeller, async (req, res) => {
  try {
    const [totals, payouts, ledger] = await Promise.all([
      getSellerWalletTotals(req.seller._id),
      SellerPayoutRequest.find({ sellerId: req.seller._id }).sort({ createdAt: -1 }).limit(50).lean(),
      SellerLedger.aggregate([
        { $match: { sellerId: new mongoose.Types.ObjectId(String(req.seller._id)) } },
        { $lookup: { from: "orders", localField: "orderId", foreignField: "_id", as: "order" } },
        { $unwind: "$order" },
        { $match: { "order.codCollectedAt": { $ne: null } } },
        { $project: { _id: 1, sellerId: 1, orderId: 1, entryType: 1, grossAmountPaise: 1, commissionAmountPaise: 1, netAmountPaise: 1, commissionRateSnapshots: 1, currency: 1, createdAt: 1 } },
        { $sort: { createdAt: -1 } },
        { $limit: 100 },
      ]),
    ]);
    res.json({
      success: true,
      wallet: {
        currency: "INR",
        credited: paiseToRupees(totals.creditedPaise),
        reservedForPayouts: paiseToRupees(totals.reservedPaise),
        available: paiseToRupees(Math.max(0, totals.creditedPaise - totals.reservedPaise)),
        paidOut: paiseToRupees(totals.paidPaise),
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
  const lockToken = crypto.randomUUID();
  const now = new Date();
  let lockAcquired = false;
  try {
    const locked = await Seller.findOneAndUpdate(
      {
        _id: req.seller._id,
        status: "active",
        $or: [
          { walletReservationLockUntil: null },
          { walletReservationLockUntil: { $lt: now } },
        ],
      },
      {
        $set: {
          walletReservationLockToken: lockToken,
          walletReservationLockUntil: new Date(now.getTime() + 15000),
        },
      },
      { new: true }
    );
    if (!locked) return res.status(409).json({ success: false, message: "Another wallet request is being processed. Please retry in a few seconds." });
    lockAcquired = true;

    const totals = await getSellerWalletTotals(req.seller._id);
    const availablePaise = totals.creditedPaise - totals.reservedPaise;
    if (amountPaise > availablePaise) {
      return res.status(409).json({ success: false, message: "Insufficient available wallet balance." });
    }

    const payout = await SellerPayoutRequest.create({
      sellerId: req.seller._id,
      amountPaise,
      sellerNote,
      status: "Requested",
    });
    res.status(201).json({
      success: true,
      message: "Payout request submitted. Funds are reserved pending admin review.",
      payout: { ...payout.toObject(), amount: paiseToRupees(payout.amountPaise) },
    });
  } catch (error) {
    console.error("Seller payout request error:", error.message);
    res.status(500).json({ success: false, message: "Payout request could not be submitted." });
  } finally {
    if (lockAcquired) {
      await Seller.updateOne(
        { _id: req.seller._id, walletReservationLockToken: lockToken },
        { $set: { walletReservationLockToken: null, walletReservationLockUntil: null } }
      ).catch((error) => console.error("Wallet reservation lock release error:", error.message));
    }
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

    // A marketplace order containing only seller-managed lines becomes globally
    // Delivered when every seller line is Delivered. Mixed legacy orders remain
    // under admin delivery control so seller fulfillment cannot deliver others' items.
    const refreshedOrder = await Order.findById(id).select("_id status items").lean();
    const allLinesSellerManaged = refreshedOrder?.items?.length > 0 &&
      refreshedOrder.items.every((item) => Boolean(item.sellerId));
    const allSellerLinesDelivered = allLinesSellerManaged &&
      refreshedOrder.items.every((item) => item.fulfillmentStatus === "Delivered");
    if (allSellerLinesDelivered && refreshedOrder.status !== "Delivered" && refreshedOrder.status !== "Cancelled") {
      await Order.updateOne(
        { _id: id, status: { $nin: ["Delivered", "Cancelled"] } },
        { $set: { status: "Delivered", deliveredAt: new Date() } }
      );
    }

    res.json({ success: true, message: "Seller fulfillment status updated.", status: nextStatus });
  } catch (error) {
    console.error("Seller order status update error:", error.message);
    res.status(500).json({ success: false, message: "Seller order status could not be updated." });
  }
});

module.exports = router;
