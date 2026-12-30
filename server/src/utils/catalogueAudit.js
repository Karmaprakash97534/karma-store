const { isPlaceholderProductImageUrl } = require("./productImageUrl");

const CATALOGUE_TARGETS = Object.freeze({
  Fashion: 120,
  Electronics: 80,
  Beauty: 60,
  "Home & Kitchen": 60,
  Sports: 50,
  "Toys & Baby": 40,
  Grocery: 40,
  Books: 25,
  Accessories: 25,
});

const CATEGORY_ALIASES = Object.freeze({
  Fashion: ["fashion", "t-shirts", "tshirt", "shirts", "jeans", "hoodies", "sweatshirts", "jackets", "dresses", "trousers", "ethnic wear", "footwear"],
  Electronics: ["electronics", "mobile", "mobiles", "computers", "audio", "wearables", "accessories - electronics"],
  Beauty: ["beauty", "skincare", "haircare", "makeup", "personal care"],
  "Home & Kitchen": ["home & kitchen", "home", "kitchen", "home decor", "furniture", "lighting"],
  Sports: ["sports", "fitness", "gym", "outdoor", "sports & fitness"],
  "Toys & Baby": ["toys & baby", "toys", "baby", "kids toys", "baby care"],
  Grocery: ["grocery", "groceries", "food", "staples", "snacks", "beverages"],
  Books: ["books", "stationery", "notebooks", "educational"],
  Accessories: ["accessories", "bags", "watches", "jewellery", "belts", "wallets", "sunglasses"],
});

function normalizeBrand(value) {
  return String(value || "").trim().toLocaleLowerCase("en");
}

function classifyCategory(value) {
  const normalized = String(value || "").trim().toLocaleLowerCase("en");
  return Object.entries(CATEGORY_ALIASES).find(([, aliases]) =>
    aliases.includes(normalized)
  )?.[0] || null;
}

function summarizeCatalogue(products, registryRecords = []) {
  const activeProducts = products.filter((product) => product.active !== false);
  const registry = new Map(
    registryRecords.map((record) => [normalizeBrand(record.normalizedName || record.name), record])
  );
  const brands = new Map();
  const categoryCounts = Object.fromEntries(Object.keys(CATALOGUE_TARGETS).map((name) => [name, 0]));
  let unclassifiedCategoryCount = 0;
  let missingBrandCount = 0;
  let missingImageCount = 0;
  let placeholderImageCount = 0;

  for (const product of activeProducts) {
    const category = classifyCategory(product.category);
    if (category) categoryCounts[category] += 1;
    else unclassifiedCategoryCount += 1;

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

  const categoryTargets = Object.entries(CATALOGUE_TARGETS).map(([category, target]) => ({
    category,
    target,
    activeProducts: categoryCounts[category],
    remaining: Math.max(0, target - categoryCounts[category]),
    overTarget: Math.max(0, categoryCounts[category] - target),
  }));

  return {
    activeProductCount: activeProducts.length,
    inactiveProductCount: products.length - activeProducts.length,
    catalogueTarget: Object.values(CATALOGUE_TARGETS).reduce((sum, count) => sum + count, 0),
    classifiedProductCount: Object.values(categoryCounts).reduce((sum, count) => sum + count, 0),
    unclassifiedCategoryCount,
    categoryCounts,
    categoryTargets,
    remainingToTarget: categoryTargets.reduce((sum, item) => sum + item.remaining, 0),
    missingBrandCount,
    missingImageCount,
    placeholderImageCount,
    distinctBrandCount: brandSummary.length,
    verifiedBrandCount: brandSummary.filter((brand) => brand.verificationStatus === "verified" && brand.hasEvidence).length,
    unverifiedBrandCount: brandSummary.filter((brand) => brand.verificationStatus !== "verified" || !brand.hasEvidence).length,
    brands: brandSummary,
  };
}

module.exports = { CATALOGUE_TARGETS, classifyCategory, normalizeBrand, summarizeCatalogue };
