import test from "node:test";
import assert from "node:assert/strict";
import { getAvailableBrands, normalizeBrand } from "./brandFilters.js";

test("normalizes case, surrounding whitespace, and repeated spaces", () => {
  assert.equal(normalizeBrand("  SAMSUNG   India "), "samsung india");
});

test("deduplicates brand variants and prefers directory display names", () => {
  const brands = getAvailableBrands(
    ["  Samsung India ", "Tata"],
    [{ brand: "samsung india" }, { brand: "TATA " }, { brand: "OnePlus" }]
  );
  assert.deepEqual(brands, ["OnePlus", "Samsung India", "Tata"]);
});

test("ignores empty values and safely falls back to catalogue brands", () => {
  assert.deepEqual(
    getAvailableBrands([], [{ brand: "  " }, { brand: "boAt" }, { brand: null }]),
    ["boAt"]
  );
});

test("handles malformed collection inputs without throwing", () => {
  assert.deepEqual(getAvailableBrands(null, null), []);
});
