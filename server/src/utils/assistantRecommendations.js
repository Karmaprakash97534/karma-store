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
      return { product, score };
    })
    .filter((item) => terms.length === 0 || item.score > 0)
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

module.exports = { parseBudget, buildProductSuggestions };
