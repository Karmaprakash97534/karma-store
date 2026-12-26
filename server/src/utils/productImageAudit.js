const PLACEHOLDER_HOSTS = new Set([
  "placehold.co",
  "via.placeholder.com",
  "placeholder.com",
  "dummyimage.com",
]);

function getProductImages(product) {
  return [product?.image, ...(Array.isArray(product?.images) ? product.images : [])]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
}

function classifyImageUrl(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return "invalid";
  }
  if (!["http:", "https:"].includes(parsed.protocol)) return "invalid";
  const hostname = parsed.hostname.toLowerCase();
  if (PLACEHOLDER_HOSTS.has(hostname)) return "placeholder";
  return "candidate";
}

function auditProductImages(products) {
  const seen = new Map();
  const issues = [];
  let imageCount = 0;
  for (const product of Array.isArray(products) ? products : []) {
    const images = getProductImages(product);
    imageCount += images.length;
    if (!images.length) {
      issues.push({ slug: product?.slug || "", name: product?.name || "", issue: "missing-image" });
      continue;
    }
    for (const url of images) {
      const kind = classifyImageUrl(url);
      if (kind !== "candidate") {
        issues.push({ slug: product?.slug || "", name: product?.name || "", issue: kind, url });
      }
      const key = url.toLowerCase();
      if (seen.has(key)) {
        issues.push({ slug: product?.slug || "", name: product?.name || "", issue: "duplicate-url", url, duplicateOf: seen.get(key) });
      } else {
        seen.set(key, product?.slug || product?.name || "unknown");
      }
    }
  }
  return {
    productCount: Array.isArray(products) ? products.length : 0,
    imageCount,
    issueCount: issues.length,
    issues,
  };
}

module.exports = { auditProductImages, classifyImageUrl };
