const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const QuoteRequest = require("../models/QuoteRequest");
const requireAdmin = require("../middleware/requireAdmin");
const { createRateLimitKey, consumeRateLimit } = require("../utils/sellerRateLimit");
const { normalizeGstin, normalizePurchaseOrderReference } = require("../utils/businessBuyerValidation");
const { canTransitionQuoteStatus } = require("../utils/quoteStatus");

const router = express.Router();

router.post("/", async (req, res) => {
  const body = req.body || {};
  const productId = String(body.productId || "");
  const buyerName = String(body.buyerName || "").trim();
  const buyerEmail = String(body.buyerEmail || "").trim().toLowerCase();
  const buyerPhone = String(body.buyerPhone || "").replace(/[\s-]/g, "");
  const businessName = String(body.businessName || "").trim();
  const buyerGstin = normalizeGstin(body.buyerGstin);
  const purchaseOrderReference = normalizePurchaseOrderReference(body.purchaseOrderReference);
  const message = String(body.message || "").trim();
  const quantity = Number(body.quantity);

  if (!mongoose.isValidObjectId(productId)) return res.status(400).json({ success: false, message: "Valid product is required." });
  if (!buyerName || buyerName.length > 100) return res.status(400).json({ success: false, message: "Enter your name (maximum 100 characters)." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail) || buyerEmail.length > 254) return res.status(400).json({ success: false, message: "Enter a valid email address." });
  if (!/^[6-9]\d{9}$/.test(buyerPhone)) return res.status(400).json({ success: false, message: "Enter a valid 10-digit Indian mobile number." });
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000000) return res.status(400).json({ success: false, message: "Quantity must be a whole number from 1 to 1,000,000." });
  if (businessName.length > 120 || message.length > 1000 || purchaseOrderReference === null) return res.status(400).json({ success: false, message: "Business name, purchase order reference or message is invalid or too long." });
  if (buyerGstin === null) return res.status(400).json({ success: false, message: "Enter a valid 15-character GSTIN or leave it blank." });

  try {
    const key = createRateLimitKey("quote-request", req.ip || req.socket.remoteAddress || "unknown");
    const limit = await consumeRateLimit({ collection: mongoose.connection.collection("seller_rate_limits"), key, limit: 5, windowMs: 60 * 60 * 1000 });
    if (!limit.allowed) {
      res.set("Retry-After", String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))));
      return res.status(429).json({ success: false, message: "Too many quote requests. Please try again later." });
    }
    const product = await Product.findOne({ _id: productId, active: true, approvalStatus: { $in: ["approved", null] } }).select("name sellerId wholesaleEnabled wholesalePrice minimumOrderQuantity").lean();
    if (!product || !product.wholesaleEnabled) return res.status(404).json({ success: false, message: "Wholesale quote is not available for this product." });
    if (quantity < Number(product.minimumOrderQuantity || 1)) return res.status(400).json({ success: false, message: `Minimum order quantity is ${Number(product.minimumOrderQuantity || 1)}.` });
    const quote = await QuoteRequest.create({
      productId: product._id, sellerId: product.sellerId || null, productName: product.name,
      requestedQuantity: quantity, buyerName, buyerEmail, buyerPhone, businessName, buyerGstin, purchaseOrderReference, message,
    });
    return res.status(201).json({ success: true, message: "Your bulk quote request has been submitted. KARVIO will contact you.", requestId: quote._id });
  } catch (error) {
    console.error("Quote request error:", error.message);
    return res.status(503).json({ success: false, message: "Quote request service is temporarily unavailable. Please try again." });
  }
});

router.get("/admin", requireAdmin, async (req, res) => {
  try {
    const status = String(req.query.status || "");
    const filter = ["Pending", "Contacted", "Quoted", "Accepted", "Declined"].includes(status) ? { status } : {};
    const requests = await QuoteRequest.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    return res.json({ success: true, count: requests.length, requests });
  } catch (error) {
    console.error("Admin quote list error:", error.message);
    return res.status(500).json({ success: false, message: "Quote requests could not be loaded." });
  }
});

router.patch("/admin/:id", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid quote request ID." });
  const status = String(req.body?.status || "");
  const note = String(req.body?.sellerNote || "").trim();
  const rawPrice = req.body?.quotedUnitPrice;
  const quotedUnitPrice = rawPrice === "" || rawPrice === null || rawPrice === undefined ? null : Number(rawPrice);
  if (!["Contacted", "Quoted", "Accepted", "Declined"].includes(status)) return res.status(400).json({ success: false, message: "Choose a valid quote status." });
  if (note.length > 1000 || (status === "Quoted" && (!Number.isFinite(quotedUnitPrice) || quotedUnitPrice < 0))) return res.status(400).json({ success: false, message: "A valid unit price is required when marking a request Quoted." });
  try {
    const existing = await QuoteRequest.findById(req.params.id).select("status").lean();
    if (!existing) return res.status(404).json({ success: false, message: "Quote request not found." });
    if (!canTransitionQuoteStatus(existing.status, status)) {
      return res.status(409).json({ success: false, message: `Quote cannot move from ${existing.status} to ${status}.` });
    }
    // Include the current status in the update filter so concurrent admin actions
    // cannot overwrite a newer transition.
    const request = await QuoteRequest.findOneAndUpdate(
      { _id: req.params.id, status: existing.status },
      { $set: {
        status,
        sellerNote: note,
        ...(status === "Quoted" ? { quotedUnitPrice } : {}),
        reviewedByAdminId: String(req.admin.id),
        reviewedAt: new Date(),
      } },
      { new: true, runValidators: true }
    );
    if (!request) return res.status(409).json({ success: false, message: "Quote status changed. Refresh and retry." });
    return res.json({ success: true, message: "Quote request updated.", request });
  } catch (error) {
    console.error("Quote update error:", error.message);
    return res.status(500).json({ success: false, message: "Quote request could not be updated." });
  }
});

module.exports = router;
