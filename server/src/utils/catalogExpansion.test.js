"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildExpansionCatalog } = require("../catalogExpansion");

test("KARVIO expansion catalogue contains exactly 500 unique demo listings", () => {
  const products = buildExpansionCatalog();

  assert.equal(products.length, 500);
  assert.equal(new Set(products.map((product) => product.slug)).size, 500);
  assert.equal(new Set(products.map((product) => product.styleCode)).size, 500);
});

test("expansion listings stay unavailable until supplier stock is verified", () => {
  const products = buildExpansionCatalog();

  for (const product of products) {
    assert.equal(product.stock, 0, `Unexpected saleable stock for ${product.slug}`);
    assert.equal(product.active, true);
    assert.ok(product.brand.startsWith("KARVIO"));
    assert.match(product.description, /verified against the final supplier label/i);
    assert.ok(Array.isArray(product.features) && product.features.length > 0);
    assert.ok(product.features.includes("Supplier specification verification pending"));
  }
});

test("each expansion listing has safe catalogue fields", () => {
  const products = buildExpansionCatalog();

  for (const product of products) {
    assert.ok(product.name.trim().length > 0);
    assert.ok(product.category.trim().length > 0);
    assert.ok(Number.isFinite(product.price) && product.price >= 0);
    assert.ok(product.image.startsWith("https://") || product.image.startsWith("http://"));
    assert.deepEqual(product.images, [product.image]);
    assert.ok(Array.isArray(product.sizes) && product.sizes.length > 0);
    assert.ok(product.slug.startsWith("karvio-"));
  }
});
