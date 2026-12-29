const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeBrandDisplayName } = require("./brandIdentity");

test("trims leading and trailing whitespace", () => {
  assert.equal(normalizeBrandDisplayName("  Tata  "), "Tata");
});

test("collapses repeated spaces, tabs, and newlines", () => {
  assert.equal(normalizeBrandDisplayName("  Tata\t Consumer\nProducts  "), "Tata Consumer Products");
});

test("normalizes compatible Unicode forms without changing display casing", () => {
  assert.equal(normalizeBrandDisplayName("  ＴＡＴＡ  "), "TATA");
  assert.equal(normalizeBrandDisplayName("boAt"), "boAt");
});

test("returns an empty string for absent values", () => {
  assert.equal(normalizeBrandDisplayName(null), "");
  assert.equal(normalizeBrandDisplayName(undefined), "");
  assert.equal(normalizeBrandDisplayName("   "), "");
});

test("stringifies non-string input safely", () => {
  assert.equal(normalizeBrandDisplayName(42), "42");
});
