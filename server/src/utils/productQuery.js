"use strict";

const ALLOWED_SORTS = new Set(["newest", "price-asc", "price-desc", "name-asc"]);
const CATEGORY_GROUPS = {
  fashion: ["fashion", "t-shirts", "shirts", "jeans", "hoodies", "shoes", "watches", "bags"],
  electronics: ["electronics", "mobiles", "audio", "computers", "accessories"],
  "home & kitchen": ["home & kitchen", "home", "kitchen", "furniture", "appliances", "decor"],
  beauty: ["beauty", "skincare", "makeup", "personal care"],
  sports: ["sports", "fitness", "outdoor"],
  "toys & baby": ["toys & baby", "toys", "baby", "kids"],
  books: ["books", "stationery"],
  grocery: ["grocery", "groceries", "daily essentials"],
};
function escapeRegex(value) {
  return value.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/[{}]/g, "\\$&");
}

function buildProductQuery(query = {}) {
  const filter = { active: true };
  const keys = ["q", "category", "brand", "minPrice", "maxPrice", "sort", "page", "limit"];
  const hasOptions = keys.some((key) => query[key] !== undefined && String(query[key]).trim() !== "");
  const search = String(query.q || "").trim();
  const category = String(query.category || "").trim();
  const brand = String(query.brand || "").trim();

  if (search.length > 100) throw new Error("Search query must be 100 characters or fewer.");
  if (category.length > 60) throw new Error("Category must be 60 characters or fewer.");
  if (brand.length > 80) throw new Error("Brand must be 80 characters or fewer.");
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ name: pattern }, { brand: pattern }, { category: pattern }, { description: pattern }];
  }
  if (category) {
    const aliases = CATEGORY_GROUPS[category.toLowerCase()];
    const values = aliases || [category];
    filter.category = { $in: values.map((value) => new RegExp("^" + escapeRegex(value) + "$", "i")) };
  }
  if (brand) filter.brand = new RegExp("^" + escapeRegex(brand) + "$", "i");

  const minPrice = query.minPrice === undefined || query.minPrice === "" ? undefined : Number(query.minPrice);
  const maxPrice = query.maxPrice === undefined || query.maxPrice === "" ? undefined : Number(query.maxPrice);
  if (minPrice !== undefined && (!Number.isFinite(minPrice) || minPrice < 0)) throw new Error("minPrice must be a non-negative number.");
  if (maxPrice !== undefined && (!Number.isFinite(maxPrice) || maxPrice < 0)) throw new Error("maxPrice must be a non-negative number.");
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) throw new Error("minPrice cannot exceed maxPrice.");
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.price = {};
    if (minPrice !== undefined) filter.price.$gte = minPrice;
    if (maxPrice !== undefined) filter.price.$lte = maxPrice;
  }

  const sortName = String(query.sort || "newest");
  if (!ALLOWED_SORTS.has(sortName)) throw new Error("sort must be newest, price-asc, price-desc or name-asc.");
  const sort = sortName === "price-asc" ? { price: 1, _id: 1 }
    : sortName === "price-desc" ? { price: -1, _id: 1 }
      : sortName === "name-asc" ? { name: 1, _id: 1 }
        : { createdAt: -1, _id: -1 };

  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 24 : Number(query.limit);
  if (!Number.isInteger(page) || page < 1 || page > 100000) throw new Error("page must be a positive integer.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("limit must be an integer from 1 to 100.");
  return { filter, sort, page, limit, skip: (page - 1) * limit, hasOptions };
}
module.exports = { buildProductQuery };
