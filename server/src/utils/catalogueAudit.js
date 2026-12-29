const { isPlaceholderProductImageUrl } = require("./productImageUrl");

function normalizeBrand(value) {
  return String(value || "").trim().toLocaleLowerCase("en");
}

function summarizeCatalogue(products, registryRecords = []) {
  const activeProducts = products.filter((product) => product.active !== false);
  const registry = new Map(
    registryRecords.map((record) => [normalizeBrand(record.normalizedName || record.name), record])
  );
  const brands = new Map();
  let missingBrandCount = 0;
  let missingImageCount = 0;
  let placeholderImageCount = 0;

  for (const product of activeProducts) {
    const brandName = String(product.brand || "").trim();
    if (!brandName) {
      missingBrandCount += 1;
    } else {
      const normalizedName = normalizeBrand(brandName);
      const current = brands.get(normalizedName) || { name: brandName, productCount: 0 };
      current.productCount += 1;
      brands.set(normalizedName, current);
    }

    const image = String(product.image || "").trim();
    if (!image) missingImageCount += 1;
    else if (isPlaceholderProductImageUrl(image)) placeholderImageCount += 1;
  }

  const brandSummary = [...brands.entries()]
    .map(([normalizedName, brand]) => {
      const record = registry.get(normalizedName);
      return {
        name: brand.name,
        productCount: brand.productCount,
        verificationStatus: record?.verificationStatus || "unverified",
        hasEvidence: Boolean(record?.evidenceUrl),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    activeProductCount: activeProducts.length,
    inactiveProductCount: products.length - activeProducts.length,
    missingBrandCount,
    missingImageCount,
    placeholderImageCount,
    distinctBrandCount: brandSummary.length,
    verifiedBrandCount: brandSummary.filter((brand) => brand.verificationStatus === "verified" && brand.hasEvidence).length,
    unverifiedBrandCount: brandSummary.filter((brand) => brand.verificationStatus !== "verified" || !brand.hasEvidence).length,
    brands: brandSummary,
  };
}

module.exports = { normalizeBrand, summarizeCatalogue };
