const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const { ProductSearchTrie } = require("../utils/productSearch");

const router = express.Router();

let suggestionIndex = null;
let suggestionIndexBuiltAt = 0;
const SUGGESTION_INDEX_TTL_MS = 60_000;

function invalidateSuggestionIndex() {
  suggestionIndex = null;
  suggestionIndexBuiltAt = 0;
}

async function getSuggestionIndex() {
  if (suggestionIndex && Date.now() - suggestionIndexBuiltAt < SUGGESTION_INDEX_TTL_MS) {
    return suggestionIndex;
  }
  const products = await Product.find({ active: true, approvalStatus: { $in: ["approved", null] } }).select("name").lean();
  const index = new ProductSearchTrie();
  for (const product of products) index.insert(product.name);
  suggestionIndex = index;
  suggestionIndexBuiltAt = Date.now();
  return index;
}

const requireAdmin = require("../middleware/requireAdmin");

function validateProduct(body) {
  const name = String(body.name || "").trim();
  const category = String(body.category || "").trim();
  const description = String(body.description || "").trim();
  const brand = String(body.brand || "").trim();
  const price = Number(body.price);
  const stock = Number(body.stock);
  const image = String(body.image || "").trim();
  const images = Array.isArray(body.images)
    ? body.images.map((url) => String(url).trim()).filter(Boolean)
    : String(body.images || "").split(/[\r\n,]+/).map((url) => url.trim()).filter(Boolean);
  const material = String(body.material || "").trim();
  const fit = String(body.fit || "").trim();
  const features = Array.isArray(body.features)
    ? body.features.map((feature) => String(feature).trim()).filter(Boolean)
    : String(body.features || "").split(/[\r\n,]+/).map((feature) => feature.trim()).filter(Boolean);
  const styleCode = String(body.styleCode || "").trim();
  const sourceUrl = String(body.sourceUrl || "").trim();
  const sizes = Array.isArray(body.sizes)
    ? body.sizes.map((size) => String(size).trim()).filter(Boolean)
    : String(body.sizes || "").split(",").map((size) => size.trim()).filter(Boolean);

  if (!name || name.length > 120) return { error: "Product name is required (maximum 120 characters)." };
  if (!category || category.length > 60) return { error: "A valid category is required (maximum 60 characters)." };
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
  }
  if (sizes.length > 30 || sizes.some((size) => size.length > 20)) return { error: "Please check the product sizes." };
  if (material.length > 160 || fit.length > 80 || styleCode.length > 60) return { error: "Please check the product quality details." };
  if (features.length > 20 || features.some((feature) => feature.length > 160)) return { error: "Please check the product feature list." };
  if (images.length > 12) return { error: "A product can have up to 12 gallery images." };
  for (const url of [...images, sourceUrl].filter(Boolean)) {
    try {
      const parsed = new URL(url);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("invalid");
    } catch {
      return { error: "Product image and source links must be valid HTTP or HTTPS URLs." };
    }
  }

  const slug = name.toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  return { value: { name, slug, category, brand, description, price, stock, image, images, material, fit, features, styleCode, sourceUrl, sizes: sizes.length ? sizes : ["One Size"], active: body.active !== false } };
}

// Public catalogue: only active products are visible to shoppers.
// DSA: Trie-backed autocomplete endpoint, registered before the /:id route.
router.get("/suggestions", async (req, res, next) => {
  try {
    const query = String(req.query.q || "").trim();
    if (query.length < 2) return res.json({ success: true, suggestions: [] });
    if (query.length > 80) return res.status(400).json({ success: false, message: "Search query is too long." });
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 8, 1), 20);
    const index = await getSuggestionIndex();
    res.json({ success: true, suggestions: index.suggest(query, limit) });
  } catch (error) {
    next(error);
  }
});
router.get("/", async (req, res, next) => {
  try {
    const products = await Product.find({ active: true, approvalStatus: { $in: ["approved", null] } }).sort({ createdAt: -1 }).lean();
    res.json({ success: true, count: products.length, products });
  } catch (error) {
    next(error);
  }
});

// Admin moderation queue contains seller-submitted products awaiting review.
router.get("/admin/review-queue", requireAdmin, async (req, res, next) => {
  try {
    const products = await Product.find({
      sellerId: { $ne: null },
      $or: [{ approvalStatus: "pending" }, { approvalStatus: { $exists: false } }],
    }).sort({ createdAt: 1 }).lean();
    res.json({ success: true, count: products.length, products });
  } catch (error) {
    next(error);
  }
});

// Admin approves or rejects only seller-owned submissions; decisions are explicit.
router.patch("/admin/:id/review", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid product ID." });
  const decision = String(req.body?.decision || "");
  if (!["approved", "rejected"].includes(decision)) return res.status(400).json({ success: false, message: "Decision must be approved or rejected." });
  try {
    const product = await Product.findOneAndUpdate(
      {
        _id: req.params.id,
        sellerId: { $ne: null },
        $or: [{ approvalStatus: "pending" }, { approvalStatus: { $exists: false } }],
      },
      { $set: { approvalStatus: decision, active: decision === "approved" } },
      { new: true, runValidators: true }
    );
    if (!product) {
      const exists = await Product.exists({ _id: req.params.id, sellerId: { $ne: null } });
      return res.status(exists ? 409 : 404).json({
        success: false,
        message: exists ? "This product has already been reviewed." : "Seller product not found.",
      });
    }
    invalidateSuggestionIndex();
    res.json({
      success: true,
      message: decision === "approved" ? "Seller product approved and published." : "Seller product rejected and kept hidden.",
      product,
    });
  } catch (error) {
    console.error("Seller product review error:", error.message);
    res.status(500).json({ success: false, message: "Seller product review failed." });
  }
});

// Admin catalogue includes inactive products for restoration and stock management.
router.get("/admin", requireAdmin, async (req, res, next) => {
  try {
    const products = await Product.find().sort({ updatedAt: -1 }).lean();
    res.json({ success: true, count: products.length, products });
  } catch (error) {
    next(error);
  }
});

router.post("/", requireAdmin, async (req, res) => {
  const validation = validateProduct(req.body || {});
  if (validation.error) return res.status(400).json({ success: false, message: validation.error });

  try {
    const baseSlug = validation.value.slug || "product";
    let slug = baseSlug;
    let suffix = 2;
    while (await Product.exists({ slug })) {
      slug = `${baseSlug}-${suffix++}`;
    }
    const product = await Product.create({ ...validation.value, slug });
    invalidateSuggestionIndex();
    res.status(201).json({ success: true, message: "Product created successfully.", product });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: "A product with this name already exists. Try a slightly different name." });
    console.error("Product create error:", error.message);
    res.status(500).json({ success: false, message: "Product could not be created." });
  }
});

router.patch("/:id", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid product ID." });
  const validation = validateProduct(req.body || {});
  if (validation.error) return res.status(400).json({ success: false, message: validation.error });

  try {
    const existing = await Product.findById(req.params.id);
    if (!existing) return res.status(404).json({ success: false, message: "Product not found." });
    const baseSlug = validation.value.slug || "product";
    let slug = baseSlug;
    let suffix = 2;
    while (await Product.exists({ slug, _id: { $ne: existing._id } })) {
      slug = `${baseSlug}-${suffix++}`;
    }
    Object.assign(existing, validation.value, { slug });
    await existing.save();
    invalidateSuggestionIndex();
    res.json({ success: true, message: "Product updated successfully.", product: existing });
  } catch (error) {
    console.error("Product update error:", error.message);
    res.status(500).json({ success: false, message: "Product could not be updated." });
  }
});

// Soft-delete keeps historical order references intact.
router.delete("/:id", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid product ID." });
  try {
    const product = await Product.findByIdAndUpdate(req.params.id, { active: false }, { new: true });
    if (!product) return res.status(404).json({ success: false, message: "Product not found." });
    res.json({ success: true, message: "Product hidden from the storefront.", product });
  } catch (error) {
    console.error("Product archive error:", error.message);
    res.status(500).json({ success: false, message: "Product could not be archived." });
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid product ID" });
    const product = await Product.findOne({ _id: req.params.id, active: true, approvalStatus: { $in: ["approved", null] } }).lean();
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });
    res.json({ success: true, product });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
