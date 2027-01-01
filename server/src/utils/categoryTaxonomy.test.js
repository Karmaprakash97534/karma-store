const test = require("node:test");
const assert = require("node:assert/strict");
const { CATEGORY_GROUPS, resolveCanonicalCategory } = require("./categoryTaxonomy");

test("canonical marketplace taxonomy includes all customer and business categories", () => {
  assert.equal(CATEGORY_GROUPS.length, 17);
  for (const category of CATEGORY_GROUPS) {
    assert.equal(resolveCanonicalCategory(category), category);
  }
});

test("legacy fashion categories map to Fashion without losing canonical grouping", () => {
  for (const category of ["T-Shirts", "Shirts", "Jeans", "Hoodies", "Sweatshirts", "Men's Fashion", "Women's Fashion", "Trousers", "Shoes", "Accessories"]) {
    assert.equal(resolveCanonicalCategory(category), "Fashion");
  }
});

test("business and consumer categories resolve independently", () => {
  assert.equal(resolveCanonicalCategory("mobile phones"), "Mobile Phones");
  assert.equal(resolveCanonicalCategory("IT & Office"), "IT & Office");
  assert.equal(resolveCanonicalCategory("cleaning supplies"), "Housekeeping");
  assert.equal(resolveCanonicalCategory("Office Furniture"), "Office Furniture");
  assert.equal(resolveCanonicalCategory("Corporate Gifting"), "Corporate Gifting");
});

test("unknown or blank categories are not silently guessed", () => {
  assert.equal(resolveCanonicalCategory("miscellaneous mystery"), null);
  assert.equal(resolveCanonicalCategory(""), null);
  assert.equal(resolveCanonicalCategory(null), null);
});
