const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeGstin, normalizePurchaseOrderReference } = require("./businessBuyerValidation");

test("normalizes a valid GSTIN to uppercase", () => {
  assert.equal(normalizeGstin("  27AAPFU0939F1ZV "), "27AAPFU0939F1ZV");
});

test("allows an omitted GSTIN", () => {
  assert.equal(normalizeGstin(""), "");
  assert.equal(normalizeGstin(undefined), "");
});

test("rejects malformed GSTIN values", () => {
  assert.equal(normalizeGstin("27AAPFU0939F1"), null);
  assert.equal(normalizeGstin("NOT-A-GSTIN-123"), null);
});

test("normalizes optional purchase order references", () => {
  assert.equal(normalizePurchaseOrderReference(" PO-2026-17 "), "PO-2026-17");
  assert.equal(normalizePurchaseOrderReference(""), "");
});

test("rejects purchase order references over 80 characters", () => {
  assert.equal(normalizePurchaseOrderReference("P".repeat(81)), null);
});
