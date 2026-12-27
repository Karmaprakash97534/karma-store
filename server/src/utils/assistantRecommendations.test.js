"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { parseBudget, buildProductSuggestions, buildProductComparison } = require("./assistantRecommendations");

const catalogue = [
  { _id: "1", slug: "black-shirt", name: "Black Cotton Shirt", category: "Fashion", price: 799, stock: 10 },
  { _id: "2", slug: "blue-jeans", name: "Blue Denim Jeans", category: "Fashion", price: 1499, stock: 4 },
  { _id: "3", slug: "wireless-headphones", name: "Wireless Headphones", category: "Electronics", price: 999, stock: 5 },
  { _id: "4", slug: "out-of-stock-shirt", name: "White Shirt", category: "Fashion", price: 499, stock: 0 },
  { _id: "5", slug: "premium-shirt", name: "Premium Shirt", category: "Fashion", price: 2499, stock: 2 },
];

test("parses rupee budget with Indian comma formatting", () => {
  assert.equal(parseBudget("₹1,000 ke andar kya options hain?"), 1000);
});

test("parses textual budget and rejects missing or invalid budgets", () => {
  assert.equal(parseBudget("under 1500"), 1500);
  assert.equal(parseBudget("budget of Rs. 2,000"), 2000);
  assert.equal(parseBudget("show me shirts"), null);
  assert.equal(parseBudget("under 0"), null);
});

test("returns relevant products within budget and excludes unavailable stock", () => {
  const result = buildProductSuggestions(catalogue, "₹1,000 ke andar kya options hain?");
  assert.deepEqual(result.map((item) => item.slug), ["black-shirt", "wireless-headphones"]);
});

test("prioritizes product-name matches over category-only matches", () => {
  const result = buildProductSuggestions(catalogue, "shirt");
  assert.equal(result[0].slug, "black-shirt");
  assert.equal(result.some((item) => item.slug === "premium-shirt"), true);
  assert.equal(result.some((item) => item.slug === "out-of-stock-shirt"), false);
});

test("caps recommendations at four and does not expose model-only fields", () => {
  const expanded = [...catalogue, ...Array.from({ length: 6 }, (_, index) => ({
    _id: String(index + 6), slug: `extra-${index}`, name: `Extra Fashion ${index}`,
    category: "Fashion", price: 100 + index, stock: 1, internalSecret: "never return",
  }))];
  const result = buildProductSuggestions(expanded, "fashion", 100);
  assert.equal(result.length, 4);
  assert.equal(Object.hasOwn(result[0], "internalSecret"), false);
});

test("returns no out-of-stock products for a matching query", () => {
  assert.deepEqual(buildProductSuggestions(catalogue, "white shirt"), []);
});

test("compares two explicitly named in-stock products using catalogue facts", () => {
  const result = buildProductComparison(catalogue, "Compare Black Cotton Shirt and Blue Denim Jeans");
  assert.deepEqual(result.map((item) => item.name), ["Black Cotton Shirt", "Blue Denim Jeans"]);
  assert.deepEqual(result.map((item) => item.priceINR), [799, 1499]);
  assert.equal(Object.hasOwn(result[0], "internalSecret"), false);
});

test("does not fabricate a comparison when a product is missing or unavailable", () => {
  assert.deepEqual(buildProductComparison(catalogue, "Black Cotton Shirt vs White Shirt"), []);
  assert.deepEqual(buildProductComparison(catalogue, "Black Cotton Shirt vs unknown gadget"), []);
});
