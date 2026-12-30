export const marketplaceCategories = [
  { name: "Company & Corporate Supplies", icon: "🏢", detail: "Bulk supplies for offices, IT teams & businesses", matches: ["stationery", "housekeeping", "it & office", "company products", "corporate supplies", "packaging", "office furniture", "industrial safety", "corporate gifting"] },
  { name: "Fashion", icon: "👕", detail: "Clothing, shoes & accessories", matches: ["fashion", "women's fashion", "men's fashion", "t-shirts", "shirts", "jeans", "hoodies", "sweatshirts", "trousers", "shoes", "accessories", "watches", "bags"] },
  { name: "Electronics", icon: "🎧", detail: "Electronics, audio & gadgets", matches: ["electronics", "audio", "gadgets"] },
  { name: "Mobile Phones", icon: "📱", detail: "Smartphones, chargers & mobile accessories", matches: ["mobile phones", "mobiles", "smartphones", "mobile accessories"] },
  { name: "Laptops", icon: "💻", detail: "Laptops, computers & accessories", matches: ["laptops", "computers", "computer accessories"] },
  { name: "IT & Office Products", icon: "🖨️", detail: "IT equipment, printers & office technology", matches: ["it & office", "it products", "office products", "office equipment", "networking"] },
  { name: "Stationery", icon: "✏️", detail: "Paper, pens, notebooks & school supplies", matches: ["stationery", "school supplies"] },
  { name: "Books", icon: "📚", detail: "Books, educational reading & reference", matches: ["books", "book", "novels", "textbooks", "reference books", "educational books"] },
  { name: "Housekeeping & Cleaning", icon: "🧹", detail: "Cleaning chemicals, tools & facility supplies", matches: ["housekeeping", "cleaning", "cleaning supplies", "facility supplies"] },
  { name: "Home & Kitchen", icon: "🏠", detail: "Home, decor & appliances", matches: ["home & kitchen", "home", "kitchen", "furniture", "appliances", "decor"] },
  { name: "Beauty", icon: "✨", detail: "Skincare & personal care", matches: ["beauty", "skincare", "makeup", "personal care"] },
  { name: "Sports", icon: "🏃", detail: "Fitness & outdoor gear", matches: ["sports", "fitness", "outdoor"] },
  { name: "Toys & Baby", icon: "🧸", detail: "Toys, baby & learning", matches: ["toys & baby", "toys", "baby", "kids"] },
  { name: "Grocery", icon: "🛒", detail: "Daily essentials", matches: ["grocery", "groceries", "daily essentials"] },
];

export function normalizeMarketplaceCategory(value = "") {
  return String(value).trim().toLowerCase().replace(/\\s+/g, " ");
}

export function getMarketplaceCategories() {
  return marketplaceCategories;
}

export function matchesMarketplaceCategory(category, productCategory) {
  const value = normalizeMarketplaceCategory(productCategory);
  if (!value) return false;
  return normalizeMarketplaceCategory(category.name) === value ||
    category.matches.some((alias) => normalizeMarketplaceCategory(alias) === value);
}
