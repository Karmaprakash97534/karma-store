const { isPlaceholderProductImageUrl } = require("./productImageUrl");
const { classifyCategory } = require("./catalogueAudit");

function isHttpUrl(value) {
  if (!value) return false;
  try {
    const parsed = new URL(String(value));
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function slugify(value) {
  return String(value || "").trim().toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/**
 * Build a non-mutating import preview. This module never connects to MongoDB
 * and never marks a brand as verified; a human reviewer must inspect evidence.
 */
function buildCatalogueImportPlan(rows) {
  if (!Array.isArray(rows)) {
    throw new TypeError("Catalogue import input must be an array.");
  }

  const seenSlugs = new Set();
  const items = rows.map((row, index) => {
    const blockers = [];
    const name = String(row?.name || "").trim();
    const category = String(row?.category || "").trim();
    const brand = String(row?.brand || "").trim();
    const slug = String(row?.slug || slugify(name)).trim().toLowerCase();
    const rawPrice = row?.price;
    const rawStock = row?.stock;
    const price = rawPrice === null || rawPrice === undefined || String(rawPrice).trim() === ""
      ? Number.NaN
      : Number(rawPrice);
    const stock = rawStock === null || rawStock === undefined || String(rawStock).trim() === ""
      ? Number.NaN
      : Number(rawStock);
    const image = String(row?.image || "").trim();
    const assetPermissionEvidenceUrl = String(row?.assetPermissionEvidenceUrl || "").trim();
    const brandEvidenceUrl = String(row?.brandEvidenceUrl || "").trim();

    if (!name) blockers.push("Product name is required.");
    if (!category) blockers.push("Product category is required.");
    else if (!classifyCategory(category)) blockers.push("Product category is not in the approved 500-item catalogue allocation.");
    if (!Number.isFinite(price) || price < 0) blockers.push("A valid non-negative price is required.");
    if (!Number.isInteger(stock) || stock <= 0 || stock > 1000000) blockers.push("Verified sellable stock must be a whole number from 1 to 1,000,000.");
    if (!slug) blockers.push("A valid product slug is required.");
    if (slug && seenSlugs.has(slug)) blockers.push("Duplicate product slug in import batch.");
    if (slug) seenSlugs.add(slug);

    if (!image) blockers.push("Authorized product image is required.");
    else if (!isHttpUrl(image)) blockers.push("Product image must use HTTP or HTTPS.");
    else if (isPlaceholderProductImageUrl(image)) blockers.push("Placeholder product images are not allowed.");

    if (image && !isHttpUrl(assetPermissionEvidenceUrl)) {
      blockers.push("HTTP/HTTPS asset permission evidence is required before image import.");
    }
    if (brand && brandEvidenceUrl && !isHttpUrl(brandEvidenceUrl)) {
      blockers.push("Brand evidence must use HTTP or HTTPS.");
    }

    return {
      row: index + 1,
      slug,
      name,
      category,
      price: Number.isFinite(price) ? price : null,
      stock: Number.isInteger(stock) ? stock : null,
      brand: brand || null,
      brandReview: brand ? (isHttpUrl(brandEvidenceUrl) ? "evidence-provided-review-required" : "unverified-review-required") : "not-supplied",
      image,
      imagePermissionEvidenceProvided: isHttpUrl(assetPermissionEvidenceUrl),
      status: blockers.length ? "needs-review" : "ready-for-human-review",
      blockers,
    };
  });

  return {
    planType: "non-mutating-catalogue-import-preview",
    databaseWrites: false,
    automaticBrandVerification: false,
    totalRows: items.length,
    readyForHumanReview: items.filter((item) => item.status === "ready-for-human-review").length,
    needsReview: items.filter((item) => item.status === "needs-review").length,
    items,
  };
}

module.exports = { buildCatalogueImportPlan, slugify };
