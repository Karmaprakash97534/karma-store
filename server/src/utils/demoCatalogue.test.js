const test = require("node:test");
const assert = require("node:assert/strict");
const { buildDemoProducts, categories } = require("../demoCatalogue");

test("builds exactly 500 unique demo products across all requested categories", () => {
  const products = buildDemoProducts();
  assert.equal(products.length, 500);
  assert.equal(new Set(products.map((product) => product.slug)).size, 500);
  assert.deepEqual(
    [...new Set(products.map((product) => product.category))].sort(),
    categories.map((category) => category.name).sort()
  );
});

test("keeps every demo product unpublished and out of stock pending review", () => {
  for (const product of buildDemoProducts()) {
    assert.equal(product.active, false);
    assert.equal(product.approvalStatus, "pending");
    assert.equal(product.stock, 0);
    assert.equal(product.wholesaleEnabled, false);
    assert.match(product.slug, /^karvio-demo-/);
  }
});

test("includes stationery, cleaning, office and mobile/laptop catalogue coverage", () => {
  const products = buildDemoProducts();
  const names = new Set(categories.map((category) => category.name));
  assert.ok(names.has("Stationery"));
  assert.ok(names.has("Cleaning & Housekeeping"));
  assert.ok(names.has("IT & Office"));
  const electronics = products.filter((product) => product.category === "Electronics");
  assert.ok(electronics.some((product) => /smartphone|mobile phone/i.test(product.name)));
  assert.ok(electronics.some((product) => /laptop/i.test(product.name)));
});
