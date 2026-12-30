const test = require("node:test");
const assert = require("node:assert/strict");
const { classifyCategory, summarizeCatalogue } = require("./catalogueAudit");

test("catalogue audit counts missing brands, missing images and placeholders", () => {
  const report = summarizeCatalogue([
    { name: "Unbranded item", slug: "unbranded", active: true, brand: "", image: "" },
    { name: "Placeholder item", slug: "placeholder", active: true, brand: "Demo", image: "https://placehold.co/600x600" },
    { name: "Inactive item", slug: "inactive", active: false, brand: "", image: "" },
  ]);

  assert.equal(report.activeProductCount, 2);
  assert.equal(report.inactiveProductCount, 1);
  assert.equal(report.missingBrandCount, 1);
  assert.equal(report.missingImageCount, 1);
  assert.equal(report.placeholderImageCount, 1);
  assert.equal(report.distinctBrandCount, 1);
  assert.equal(report.unverifiedBrandCount, 1);
});

test("catalogue audit normalizes brand names and only counts evidence-backed verified brands", () => {
  const report = summarizeCatalogue([
    { name: "A", active: true, brand: " ACME India ", image: "https://cdn.example.com/a.jpg" },
    { name: "B", active: true, brand: "acme india", image: "https://cdn.example.com/b.jpg" },
    { name: "C", active: true, brand: "Pending Brand", image: "https://cdn.example.com/c.jpg" },
  ], [
    { name: "Acme India", normalizedName: "acme india", verificationStatus: "verified", evidenceUrl: "https://brand.example.com" },
    { name: "Pending Brand", normalizedName: "pending brand", verificationStatus: "verified", evidenceUrl: "" },
  ]);

  assert.equal(report.distinctBrandCount, 2);
  assert.equal(report.verifiedBrandCount, 1);
  assert.equal(report.unverifiedBrandCount, 1);
  assert.equal(report.brands.find((brand) => brand.name === "ACME India").productCount, 2);
});

test("catalogue audit handles an empty catalogue", () => {
  const report = summarizeCatalogue([]);
  assert.equal(report.activeProductCount, 0);
  assert.equal(report.distinctBrandCount, 0);
  assert.deepEqual(report.brands, []);
});

test("catalogue audit maps subcategories to the 500-product allocation and reports remaining gaps", () => {
  const report = summarizeCatalogue([
    { name: "Tee", category: "T-Shirts", active: true, brand: "KARVIO", image: "https://cdn.example.com/tee.jpg" },
    { name: "Headphones", category: "Electronics", active: true, brand: "KARVIO", image: "https://cdn.example.com/headphones.jpg" },
    { name: "Unknown", category: "Collectibles", active: true, brand: "KARVIO", image: "https://cdn.example.com/unknown.jpg" },
    { name: "Inactive", category: "Books", active: false, brand: "KARVIO", image: "https://cdn.example.com/book.jpg" },
  ]);

  assert.equal(report.catalogueTarget, 500);
  assert.equal(report.activeProductCount, 3);
  assert.equal(report.categoryCounts.Fashion, 1);
  assert.equal(report.categoryCounts.Electronics, 1);
  assert.equal(report.categoryCounts.Books, 0);
  assert.equal(report.unclassifiedCategoryCount, 1);
  assert.equal(report.categoryTargets.find((item) => item.category === "Fashion").remaining, 119);
  assert.equal(report.categoryTargets.find((item) => item.category === "Electronics").remaining, 79);
  assert.equal(report.remainingToTarget, 498);
});

test("catalogue audit recognizes every clothing category currently used by the seed catalogue", () => {
  const categories = ["T-Shirts", "Shirts", "Jeans", "Hoodies", "Sweatshirts"];
  for (const category of categories) {
    assert.equal(classifyCategory(category), "Fashion", category);
  }
});
