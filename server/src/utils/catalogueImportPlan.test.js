const test = require("node:test");
const assert = require("node:assert/strict");
const { buildCatalogueImportPlan, slugify } = require("./catalogueImportPlan");

test("catalogue import preview accepts only rows with required fields and image permission evidence", () => {
  const report = buildCatalogueImportPlan([{
    name: "Handloom Cotton Shirt",
    category: "Fashion",
    price: 1299,
    stock: 12,
    brand: "Example Weaves",
    brandEvidenceUrl: "https://brand.example/about",
    image: "https://cdn.example/products/shirt.jpg",
    assetPermissionEvidenceUrl: "https://seller.example/asset-permission/123",
  }]);

  assert.equal(report.databaseWrites, false);
  assert.equal(report.automaticBrandVerification, false);
  assert.equal(report.readyForHumanReview, 1);
  assert.equal(report.items[0].slug, "handloom-cotton-shirt");
  assert.equal(report.items[0].brandReview, "evidence-provided-review-required");
});

test("catalogue import preview blocks placeholders, missing image permission and duplicate slugs", () => {
  const report = buildCatalogueImportPlan([
    { name: "Demo One", category: "Home", price: 100, stock: 2, image: "https://placehold.co/600x600" },
    { name: "Demo One", category: "Home", price: 100, stock: 2, image: "https://cdn.example/demo.jpg" },
  ]);

  assert.equal(report.needsReview, 2);
  assert.ok(report.items[0].blockers.some((item) => item.includes("Placeholder")));
  assert.ok(report.items[1].blockers.some((item) => item.includes("Duplicate")));
  assert.ok(report.items[1].blockers.some((item) => item.includes("permission")));
});

test("catalogue import preview rejects invalid values and malformed evidence URLs", () => {
  const report = buildCatalogueImportPlan([{
    name: "Invalid Product",
    category: "Fashion",
    price: -10,
    stock: 0,
    brand: "Unknown Brand",
    brandEvidenceUrl: "javascript:alert(1)",
    image: "file:///tmp/product.jpg",
    assetPermissionEvidenceUrl: "not-a-url",
  }]);

  assert.equal(report.needsReview, 1);
  assert.ok(report.items[0].blockers.some((item) => item.includes("price")));
  assert.ok(report.items[0].blockers.some((item) => item.includes("HTTP or HTTPS")));
  assert.equal(report.items[0].brandReview, "unverified-review-required");
});

test("catalogue import preview rejects missing, null and blank prices", () => {
  const report = buildCatalogueImportPlan([
    { name: "Missing Price", category: "Home", stock: 1, image: "https://cdn.example/a.jpg", assetPermissionEvidenceUrl: "https://seller.example/a" },
    { name: "Null Price", category: "Home", price: null, stock: 1, image: "https://cdn.example/b.jpg", assetPermissionEvidenceUrl: "https://seller.example/b" },
    { name: "Blank Price", category: "Home", price: " ", stock: 1, image: "https://cdn.example/c.jpg", assetPermissionEvidenceUrl: "https://seller.example/c" },
  ]);

  assert.equal(report.needsReview, 3);
  for (const item of report.items) {
    assert.ok(item.blockers.some((blocker) => blocker.includes("price")));
    assert.equal(item.price, null);
  }
});

test("slugify normalizes names predictably", () => {
  assert.equal(slugify("  Cotton & Linen Shirt  "), "cotton-linen-shirt");
});

test("catalogue import preview requires an array", () => {
  assert.throws(() => buildCatalogueImportPlan({}), /must be an array/);
});

test("catalogue import preview requires positive verified stock and an allocated category", () => {
  const report = buildCatalogueImportPlan([
    { name: "No Stock", category: "Fashion", price: 100, image: "https://cdn.example/a.jpg", assetPermissionEvidenceUrl: "https://seller.example/a" },
    { name: "Unknown Category", category: "Miscellaneous", price: 100, stock: 4, image: "https://cdn.example/b.jpg", assetPermissionEvidenceUrl: "https://seller.example/b" },
    { name: "Valid Stock", category: "T-Shirts", price: 100, stock: 4, image: "https://cdn.example/c.jpg", assetPermissionEvidenceUrl: "https://seller.example/c" },
  ]);
  assert.equal(report.items[0].stock, null);
  assert.ok(report.items[0].blockers.some((item) => item.includes("Verified sellable stock")));
  assert.ok(report.items[1].blockers.some((item) => item.includes("approved 500-item catalogue allocation")));
  assert.equal(report.items[2].status, "ready-for-human-review");
  assert.equal(report.items[2].stock, 4);
});
