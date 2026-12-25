"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildProductQuery } = require("./productQuery");

test("default query remains active-only and legacy unpaginated", () => {
  const result = buildProductQuery({});
  assert.deepEqual(result.filter, { active: true });
  assert.equal(result.hasOptions, false);
});
test("supports search, category, brand, price range and pagination", () => {
  const result = buildProductQuery({ q: "cotton", category: "Fashion", brand: "KARVIO", minPrice: "100", maxPrice: "900", page: "2", limit: "12" });
  assert.equal(result.page, 2);
  assert.equal(result.limit, 12);
  assert.equal(result.skip, 12);
  assert.equal(result.filter.price.$gte, 100);
  assert.equal(result.filter.price.$lte, 900);
  assert.equal(result.filter.category.$in.some((pattern) => pattern.test("fashion")), true);
  assert.equal(result.filter.brand.test("karvio"), true);
  assert.equal(result.filter.$or[0].name.test("Cotton Tee"), true);
});
test("escapes regex metacharacters in search input", () => {
  const result = buildProductQuery({ q: ".*" });
  assert.equal(result.filter.$or[0].name.test("anything"), false);
  assert.equal(result.filter.$or[0].name.test(".*"), true);
});
test("rejects invalid price ranges, page sizes and sort names", () => {
  assert.throws(() => buildProductQuery({ minPrice: "900", maxPrice: "100" }), /minPrice cannot exceed maxPrice/);
  assert.throws(() => buildProductQuery({ limit: "101" }), /limit must be an integer/);
  assert.throws(() => buildProductQuery({ page: "0" }), /page must be a positive integer/);
  assert.throws(() => buildProductQuery({ sort: "random" }), /sort must be/);
});

test("marketplace category groups include their catalogue aliases", () => {
  const result = buildProductQuery({ category: "Electronics" });
  assert.equal(result.filter.category.$in.some((pattern) => pattern.test("mobiles")), true);
  assert.equal(result.filter.category.$in.some((pattern) => pattern.test("electronics")), true);
  assert.equal(result.filter.category.$in.some((pattern) => pattern.test("fashion")), false);
});
