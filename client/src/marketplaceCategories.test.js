import test from "node:test";
import assert from "node:assert/strict";
import { getMarketplaceCategories, matchesMarketplaceCategory, normalizeMarketplaceCategory } from "./marketplaceCategories.js";

const categories = getMarketplaceCategories();

test("marketplace category names are unique", () => {
  const names = categories.map(({ name }) => name);
  assert.equal(new Set(names).size, names.length);
});

test("Books and Stationery are separate categories", () => {
  const books = categories.find(({ name }) => name === "Books");
  const stationery = categories.find(({ name }) => name === "Stationery");
  assert.ok(books);
  assert.ok(stationery);
  assert.equal(matchesMarketplaceCategory(books, "books"), true);
  assert.equal(matchesMarketplaceCategory(books, "textbooks"), true);
  assert.equal(matchesMarketplaceCategory(stationery, "stationery"), true);
  assert.equal(matchesMarketplaceCategory(stationery, "books"), false);
});

test("Laptops are not classified as Company & Corporate Supplies", () => {
  const corporate = categories.find(({ name }) => name === "Company & Corporate Supplies");
  const laptops = categories.find(({ name }) => name === "Laptops");
  assert.equal(matchesMarketplaceCategory(corporate, "laptops"), false);
  assert.equal(matchesMarketplaceCategory(laptops, "laptops"), true);
});

test("category matching is case- and whitespace-tolerant", () => {
  const books = categories.find(({ name }) => name === "Books");
  assert.equal(normalizeMarketplaceCategory("  TextBooks  "), "textbooks");
  assert.equal(matchesMarketplaceCategory(books, "  TEXTBOOKS "), true);
});

test("all category groups have at least one alias", () => {
  assert.ok(categories.every(({ matches }) => Array.isArray(matches) && matches.length > 0));
});

test("specialist categories do not leak into corporate supplies", () => {
  const corporate = categories.find(({ name }) => name === "Company & Corporate Supplies");
  for (const category of ["stationery", "housekeeping", "it & office"]) {
    assert.equal(matchesMarketplaceCategory(corporate, category), false);
  }
});
