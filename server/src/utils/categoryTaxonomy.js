const CATEGORY_GROUPS = Object.freeze([
  "Fashion",
  "Electronics",
  "Home & Kitchen",
  "Beauty",
  "Sports",
  "Toys & Baby",
  "Books",
  "Grocery",
  "Stationery",
  "Housekeeping",
  "IT & Office",
  "Mobile Phones",
  "Laptops",
  "Packaging",
  "Office Furniture",
  "Industrial Safety",
  "Corporate Gifting",
]);

function normalizeCategoryKey(value) {
  return String(value || "")
    .trim()
    .toLocaleLowerCase("en")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const CATEGORY_LOOKUP = new Map();
for (const category of CATEGORY_GROUPS) {
  CATEGORY_LOOKUP.set(normalizeCategoryKey(category), category);
}

const aliases = {
  Fashion: ["apparel", "clothing", "mens fashion", "womens fashion", "men s fashion", "women s fashion", "t shirts", "shirts", "jeans", "hoodies", "sweatshirts", "trousers", "shoes", "footwear", "accessories"],
  Electronics: ["consumer electronics", "electronic accessories"],
  "Home & Kitchen": ["home", "kitchen", "home and living", "home appliances"],
  Beauty: ["personal care", "skincare", "cosmetics"],
  Sports: ["fitness", "gym", "outdoor sports"],
  "Toys & Baby": ["toys", "baby products", "baby care"],
  Books: ["book", "novels", "textbooks"],
  Grocery: ["food", "food and grocery", "groceries"],
  Stationery: ["school supplies", "office stationery"],
  Housekeeping: ["cleaning", "cleaning supplies", "household cleaning"],
  "IT & Office": ["it office", "it equipment", "office supplies", "computer accessories"],
  "Mobile Phones": ["mobile", "mobiles", "smartphones", "cell phones"],
  Laptops: ["notebooks computers", "notebook computers"],
  Packaging: ["packing materials", "packaging materials"],
  "Office Furniture": ["furniture", "office chairs", "office desks"],
  "Industrial Safety": ["safety", "ppe", "industrial safety equipment"],
  "Corporate Gifting": ["corporate gifts", "employee gifts", "business gifting"],
};

for (const [canonical, values] of Object.entries(aliases)) {
  for (const alias of values) CATEGORY_LOOKUP.set(normalizeCategoryKey(alias), canonical);
}

function resolveCanonicalCategory(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  return CATEGORY_LOOKUP.get(normalizeCategoryKey(value)) || null;
}

module.exports = { CATEGORY_GROUPS, normalizeCategoryKey, resolveCanonicalCategory };
