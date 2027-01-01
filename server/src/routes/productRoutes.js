const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const { isPlaceholderProductImageUrl } = require("../utils/productImageUrl");
const BrandRegistry = require("../models/BrandRegistry");
const BrandVerificationAudit = require("../models/BrandVerificationAudit");
const { ProductSearchTrie } = require("../utils/productSearch");
const { selectTopK } = require("../utils/productDiscovery");
const { createProductImageUpload } = require("../utils/s3ProductImages");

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
  const wholesaleEnabled = body.wholesaleEnabled === true;
  const wholesalePrice = body.wholesalePrice === undefined || body.wholesalePrice === "" ? null : Number(body.wholesalePrice);
  const minimumOrderQuantity = body.minimumOrderQuantity === undefined || body.minimumOrderQuantity === "" ? 1 : Number(body.minimumOrderQuantity);
  const gstRate = body.gstRate === undefined || body.gstRate === "" ? 0 : Number(body.gstRate);
  const hsnCode = String(body.hsnCode || "").trim();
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
  if (wholesaleEnabled && (!Number.isFinite(wholesalePrice) || wholesalePrice < 0 || wholesalePrice > price)) return { error: "Wholesale price must be a valid amount not greater than the retail price." };
  if (!Number.isInteger(minimumOrderQuantity) || minimumOrderQuantity < 1 || minimumOrderQuantity > 1000000) return { error: "Minimum wholesale quantity must be a whole number from 1 to 1,000,000." };
  if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 28) return { error: "GST rate must be between 0 and 28 percent." };
  if (hsnCode && !/^[0-9]{4,8}$/.test(hsnCode)) return { error: "HSN code must contain 4 to 8 digits." };
  if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) return { error: "Stock must be a whole number from 0 to 1,000,000." };
  if (image) {
    try {
      const parsed = new URL(image);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("invalid");
    } catch {
      return { error: "Product image must be a valid HTTP or HTTPS URL." };
    }
    if (isPlaceholderProductImageUrl(image)) return { error: "Use a real product image URL; placeholder or demo image URLs are not allowed." };
  }
  if (sizes.length > 30 || sizes.some((size) => size.length > 20)) return { error: "Please check the product sizes." };
  if (material.length > 160 || fit.length > 80 || styleCode.length > 60) return { error: "Please check the product quality details." };
  if (features.length > 20 || features.some((feature) => feature.length > 160)) return { error: "Please check the product feature list." };
  if (images.length > 12) return { error: "A product can have up to 12 gallery images." };
  for (const url of images) {
    if (isPlaceholderProductImageUrl(url)) {
      return { error: "Use real product gallery images; placeholder or demo image URLs are not allowed." };
    }
  }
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

  return { value: { name, slug, category, brand, description, price, wholesaleEnabled, wholesalePrice: wholesaleEnabled ? wholesalePrice : null, minimumOrderQuantity, gstRate, hsnCode, stock, image, images, material, fit, features, styleCode, sourceUrl, sizes: sizes.length ? sizes : ["One Size"], active: body.active !== false } };
}

// Public brand directory is derived only from active, approved catalogue listings.
// Brand names are seller/admin supplied and remain unverified until a separate ownership review exists.
router.get("/brands", async (req, res, next) => {
  try {
    const rows = await Product.aggregate([
      {
        $match: {
          active: true,
          approvalStatus: { $in: ["approved", null] },
          brand: { $type: "string", $ne: "" },
        },
      },
      {
        $set: {
          normalizedBrand: { $toLower: { $trim: { input: "$brand" } } },
          displayBrand: { $trim: { input: "$brand" } },
        },
      },
      { $match: { normalizedBrand: { $ne: "" } } },
      { $sort: { displayBrand: 1 } },
      {
        $group: {
          _id: "$normalizedBrand",
          name: { $first: "$displayBrand" },
          productCount: { $sum: 1 },
          categories: { $addToSet: "$category" },
        },
      },
      { $sort: { name: 1 } },
    ]);
    const registry = await BrandRegistry.find({ normalizedName: { $in: rows.map((brand) => brand._id) } }).lean();
    const registryByName = new Map(registry.map((record) => [record.normalizedName, record]));
    const brands = rows.map((brand) => {
      const slug = brand._id.normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const record = registryByName.get(brand._id);
      return {
        name: brand.name,
        slug,
        productCount: brand.productCount,
        categories: brand.categories.filter(Boolean).sort(),
        verificationStatus: record?.verificationStatus || "unverified",
        verificationEvidenceUrl: record?.evidenceUrl || "",
        verificationReviewedAt: record?.reviewedAt || null,
      };
    });
    return res.json({ success: true, count: brands.length, brands });
  } catch (error) {
    next(error);
  }
});

// Admin brand verification is based on active, approved catalogue brands only.
router.get("/admin/brands", requireAdmin, async (req, res, next) => {
  try {
    const rows = await Product.aggregate([
      { $match: { active: true, approvalStatus: { $in: ["approved", null] }, brand: { $type: "string", $ne: "" } } },
      { $set: { normalizedBrand: { $toLower: { $trim: { input: "$brand" } } }, displayBrand: { $trim: { input: "$brand" } } } },
      { $match: { normalizedBrand: { $ne: "" } } },
      { $group: { _id: "$normalizedBrand", name: { $first: "$displayBrand" }, productCount: { $sum: 1 }, categories: { $addToSet: "$category" } } },
      { $sort: { name: 1 } },
    ]);
    const records = await BrandRegistry.find({ normalizedName: { $in: rows.map((brand) => brand._id) } }).lean();
    const byName = new Map(records.map((record) => [record.normalizedName, record]));
    const brands = rows.map((brand) => {
      const slug = brand._id.normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const record = byName.get(brand._id);
      return { name: brand.name, slug, productCount: brand.productCount, categories: brand.categories.filter(Boolean).sort(),
        verificationStatus: record?.verificationStatus || "unverified", evidenceUrl: record?.evidenceUrl || "",
        adminNote: record?.adminNote || "", reviewedAt: record?.reviewedAt || null };
    });
    return res.json({ success: true, count: brands.length, brands });
  } catch (error) { next(error); }
});

router.patch("/admin/brands/:slug/verification", requireAdmin, async (req, res) => {
  const slug = String(req.params.slug || "").trim().toLowerCase();
  const status = String(req.body?.status || "");
  const evidenceUrl = String(req.body?.evidenceUrl || "").trim();
  const note = String(req.body?.note || "").trim();
  if (!slug || slug.length > 100 || !["unverified", "verified", "rejected"].includes(status))
    return res.status(400).json({ success: false, message: "A valid brand slug and verification status are required." });
  if (evidenceUrl.length > 500 || note.length > 500)
    return res.status(400).json({ success: false, message: "Evidence URL and note must be 500 characters or fewer." });
  if (status === "verified") {
    try { const parsed = new URL(evidenceUrl); if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("invalid"); }
    catch { return res.status(400).json({ success: false, message: "A valid HTTP or HTTPS evidence URL is required to verify a brand." }); }
  }
  if (status === "rejected" && !note)
    return res.status(400).json({ success: false, message: "A review note is required when rejecting a brand claim." });
  try {
    const rows = await Product.aggregate([
      { $match: { active: true, approvalStatus: { $in: ["approved", null] }, brand: { $type: "string", $ne: "" } } },
      { $set: { normalizedBrand: { $toLower: { $trim: { input: "$brand" } } }, displayBrand: { $trim: { input: "$brand" } } } },
      { $match: { normalizedBrand: { $ne: "" } } },
      { $group: { _id: "$normalizedBrand", name: { $first: "$displayBrand" } } },
    ]);
    const matches = rows.filter((brand) => brand._id.normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") === slug);
    if (!matches.length) return res.status(404).json({ success: false, message: "Active approved catalogue brand not found." });
    if (matches.length > 1) return res.status(409).json({ success: false, message: "Brand slug is ambiguous. Resolve the naming collision before verification." });
    const source = matches[0], normalizedName = source._id;
    const session = await mongoose.startSession();
    let saved;
    try {
      await session.withTransaction(async () => {
        const current = await BrandRegistry.findOne({ normalizedName }).session(session);
        const previousStatus = current?.verificationStatus || "unverified";
        saved = await BrandRegistry.findOneAndUpdate({ normalizedName }, { $set: {
          name: source.name, normalizedName, slug, verificationStatus: status,
          evidenceUrl: status === "verified" ? evidenceUrl : "", adminNote: note,
          reviewedByAdminId: String(req.admin.id), reviewedAt: new Date(),
        } }, { upsert: true, new: true, runValidators: true, session, setDefaultsOnInsert: true });
        await BrandVerificationAudit.create([{
          brandRegistryId: saved._id, brandName: source.name, previousStatus, newStatus: status,
          evidenceUrl: status === "verified" ? evidenceUrl : "", note, adminId: String(req.admin.id),
        }], { session });
      });
    } finally { await session.endSession(); }
    return res.json({ success: true, message: "Brand verification status and audit history saved.", brand: {
      name: saved.name, slug: saved.slug, verificationStatus: saved.verificationStatus,
      evidenceUrl: saved.evidenceUrl, adminNote: saved.adminNote, reviewedAt: saved.reviewedAt,
    } });
  } catch (error) {
    console.error("Brand verification update error:", error.message);
    return res.status(500).json({ success: false, message: "Brand verification could not be saved." });
  }
});

router.get("/admin/brands/:slug/audit", requireAdmin, async (req, res) => {
  const slug = String(req.params.slug || "").trim().toLowerCase();
  if (!slug || slug.length > 100) return res.status(400).json({ success: false, message: "Invalid brand slug." });
  try {
    const records = await BrandRegistry.find({ slug }).select("_id").lean();
    if (!records.length) return res.json({ success: true, count: 0, audit: [] });
    if (records.length > 1) return res.status(409).json({ success: false, message: "Brand slug is ambiguous." });
    const audit = await BrandVerificationAudit.find({ brandRegistryId: records[0]._id }).sort({ createdAt: -1 }).limit(100).lean();
    return res.json({ success: true, count: audit.length, audit });
  } catch (error) {
    console.error("Brand verification audit lookup error:", error.message);
    return res.status(500).json({ success: false, message: "Brand audit history could not be loaded." });
  }
});

// Admin-only: issue a short-lived URL for a private S3 product-image upload.
router.post("/admin/image-upload-url", requireAdmin, async (req, res) => {
  try {
    const result = await createProductImageUpload({ contentType: req.body?.contentType, fileName: req.body?.fileName, sizeBytes: req.body?.sizeBytes });
    return res.json({ success: true, ...result });
  } catch (error) {
    const status = Number.isInteger(error.statusCode) ? error.statusCode : 502;
    if (status >= 500) console.error("Product image upload URL error:", error.message);
    return res.status(status).json({ success: false, message: status === 502 ? "Product image upload could not be prepared." : error.message });
  }
});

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
// DSA: bounded min-heap selects the newest in-stock products without sorting the full result set.
router.get("/discovery/new-arrivals", async (req, res, next) => {
  try {
    const requestedLimit = Number.parseInt(req.query.limit, 10) || 8;
    const limit = Math.min(Math.max(requestedLimit, 1), 20);
    const products = await Product.find({
      active: true,
      stock: { $gt: 0 },
      approvalStatus: { $in: ["approved", null] },
    }).select("name slug category brand price image stock createdAt").lean();
    const newArrivals = selectTopK(products, limit, (product) => new Date(product.createdAt).getTime());
    return res.json({ success: true, count: newArrivals.length, products: newArrivals });
  } catch (error) {
    next(error);
  }
});

router.get("/", async (req, res, next) => {
  try {
    const filter = { active: true, approvalStatus: { $in: ["approved", null] } };
    const paginationRequested = req.query.page !== undefined || req.query.limit !== undefined;

    // Preserve the legacy full-catalogue response for existing storefront callers.
    // Clients can opt into bounded database reads with ?page=1&limit=24.
    if (!paginationRequested) {
      const products = await Product.find(filter).sort({ createdAt: -1, _id: -1 }).lean();
      return res.json({ success: true, count: products.length, products });
    }

    const parsePositiveInteger = (value, fallback) => {
      if (value === undefined) return fallback;
      if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value)) return null;
      const parsed = Number(value);
      return Number.isSafeInteger(parsed) ? parsed : null;
    };
    const page = parsePositiveInteger(req.query.page, 1);
    const limit = parsePositiveInteger(req.query.limit, 24);
    if (page === null || limit === null || limit > 100) {
      return res.status(400).json({
        success: false,
        message: "Page must be a positive integer and limit must be between 1 and 100.",
      });
    }

    const total = await Product.countDocuments(filter);
    const pages = Math.ceil(total / limit);
    const products = await Product.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();
    return res.json({
      success: true,
      count: total,
      products,
      pagination: { page, limit, total, pages, hasNextPage: page < pages, hasPreviousPage: page > 1 },
    });
  } catch (error) {
    next(error);
  }
});

// Admin moderation queue: seller submissions are hidden until approved.
router.get("/admin/review-queue", requireAdmin, async (req, res, next) => {
  try {
    const products = await Product.find({
      sellerId: { $ne: null },
      approvalStatus: "pending",
    }).sort({ createdAt: 1 }).lean();
    res.json({ success: true, count: products.length, products });
  } catch (error) {
    next(error);
  }
});

router.patch("/admin/:id/review", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid product ID." });
  }
  const decision = String(req.body?.decision || "");
  const note = String(req.body?.note || "").trim().slice(0, 300);
  if (!["approved", "rejected"].includes(decision)) {
    return res.status(400).json({ success: false, message: "Decision must be approved or rejected." });
  }
  try {
    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, sellerId: { $ne: null }, approvalStatus: "pending" },
      {
        $set: {
          approvalStatus: decision,
          approvalNote: note,
          active: decision === "approved",
        },
      },
      { new: true, runValidators: true }
    );
    if (!product) {
      return res.status(404).json({ success: false, message: "Pending seller product not found." });
    }
    invalidateSuggestionIndex();
    return res.json({
      success: true,
      message: decision === "approved" ? "Product approved and published." : "Product rejected and kept hidden.",
      product,
    });
  } catch (error) {
    console.error("Product moderation error:", error.message);
    return res.status(500).json({ success: false, message: "Product review could not be saved." });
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
    invalidateSuggestionIndex();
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
