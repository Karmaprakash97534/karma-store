const test = require("node:test");
const assert = require("node:assert/strict");
const { auditProductImages, classifyImageUrl } = require("./productImageAudit");

test("classifies valid product image URLs and known placeholders", () => {
  assert.equal(classifyImageUrl("https://cdn.example.com/item.jpg"), "candidate");
  assert.equal(classifyImageUrl("https://placehold.co/600x750"), "placeholder");
  assert.equal(classifyImageUrl("javascript:alert(1)"), "invalid");
  assert.equal(classifyImageUrl("not a url"), "invalid");
});

test("reports missing, placeholder, invalid and duplicate product images", () => {
  const report = auditProductImages([
    { slug: "shirt-a", name: "Shirt A", image: "https://placehold.co/600x750" },
    { slug: "shirt-b", name: "Shirt B", image: "https://cdn.example.com/shared.jpg" },
    { slug: "shirt-c", name: "Shirt C", image: "https://cdn.example.com/shared.jpg" },
    { slug: "shirt-d", name: "Shirt D", image: "javascript:alert(1)" },
    { slug: "shirt-e", name: "Shirt E", image: "" },
  ]);
  assert.equal(report.productCount, 5);
  assert.equal(report.imageCount, 4);
  assert.deepEqual(report.issues.map((item) => item.issue), [
    "placeholder",
    "duplicate-url",
    "invalid",
    "missing-image",
  ]);
  assert.equal(report.issues[1].duplicateOf, "shirt-b");
});

test("includes additional gallery URLs in the audit", () => {
  const report = auditProductImages([
    { slug: "shoe", image: "https://cdn.example.com/main.jpg", images: ["https://cdn.example.com/side.jpg"] },
  ]);
  assert.equal(report.imageCount, 2);
  assert.equal(report.issueCount, 0);
});
