"use strict";

function parseBudget(question) {
  const normalized = String(question || "").toLocaleLowerCase("en-IN");
  const match = normalized.match(/(?:₹|rs\.?|inr)\s*([\d,]+)|(?:under|below|within|budget(?: of)?)\s*(?:₹|rs\.?|inr)?\s*([\d,]+)/i);
  if (!match) return null;
  const amount = Number((match[1] || match[2]).replace(/,/g, ""));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function buildProductSuggestions(products, question, limit = 4) {
  const normalized = String(question || "").toLocaleLowerCase("en-IN");
  const budget = parseBudget(normalized);
  const stopWords = new Set([
    "the", "and", "for", "with", "under", "below", "within", "show", "suggest",
    "find", "want", "need", "please", "what", "best", "good", "product", "products",
    "kya", "hai", "hain", "ke", "ka", "ki", "mein", "mujhe", "dikhao", "batao",
    "karo", "chahiye", "rupees", "rs", "inr", "andar", "options", "option", "do",
    "compare",
  ]);
  const terms = normalized
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((term) => term.length > 1 && !/^\d+$/.test(term) && !stopWords.has(term));

  return products
    .filter((product) => Number(product.stock) > 0 && (budget === null || Number(product.price) <= budget))
    .map((product) => {
      const name = String(product.name || "").toLocaleLowerCase("en-IN");
      const searchable = [product.name, product.brand, product.category, product.description]
        .join(" ")
        .toLocaleLowerCase("en-IN");
      const score = terms.reduce(
        (total, term) => total + (searchable.includes(term) ? (name.includes(term) ? 4 : 1) : 0),
        0
      );
      return { product, score, productSearchable: searchable };
    })
    .filter((item) => terms.length === 0 || terms.every((term) => item.productSearchable.includes(term)))
    .sort((a, b) => b.score - a.score || Number(a.product.price) - Number(b.product.price))
    .slice(0, Math.max(1, Math.min(Number(limit) || 4, 4)))
    .map(({ product }) => ({
      id: String(product._id),
      slug: product.slug,
      name: product.name,
      brand: product.brand || "",
      category: product.category,
      price: Number(product.price),
      image: product.image || "",
      stock: Number(product.stock),
    }));
}

function buildProductComparison(products, question) {
  const parts = String(question || "").split(/\s+(?:and|&|vs\.?|versus|aur)\s+/i).map((part) => part.trim()).filter(Boolean);
  if (parts.length !== 2) return [];
  const ignored = new Set(["compare", "between", "which", "better", "product", "products", "please", "kya", "hai", "dono", "mein"]);
  const selected = parts.map((part) => {
    const terms = part.toLocaleLowerCase("en-IN").replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/).filter((term) => term.length > 1 && !ignored.has(term));
    if (!terms.length) return null;
    const ranked = products.map((product) => {
      const name = String(product.name || "").toLocaleLowerCase("en-IN");
      const searchable = [product.name, product.brand, product.category, product.description]
        .join(" ").toLocaleLowerCase("en-IN");
      const score = terms.reduce((sum, term) => sum + (name.includes(term) ? 4 : searchable.includes(term) ? 1 : 0), 0);
      return { product, score, exact: name.includes(terms.join(" ")) };
    }).filter((item) => item.score > 0 && Number(item.product.stock) > 0)
      .sort((a, b) => Number(b.exact) - Number(a.exact) || b.score - a.score);
    return ranked[0] || null;
  });
  if (selected.some((item) => !item) || String(selected[0].product._id) === String(selected[1].product._id)) return [];
  return selected.map(({ product }) => ({
    id: String(product._id),
    name: product.name,
    brand: product.brand || "",
    category: product.category || "",
    priceINR: Number(product.price),
    inStock: Number(product.stock) > 0,
    stock: Number(product.stock),
  }));
}

module.exports = { parseBudget, buildProductSuggestions, buildProductComparison };
