"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { indexCartItems, mergeCartItems } = require("./cartIndex");

test("HashMap index combines duplicate products in constant-time lookup structure", () => {
  const result = indexCartItems([
    { productId: "p-1", quantity: 1, title: "Keyboard" },
    { productId: "p-2", quantity: 2, title: "Mouse" },
    { productId: "p-1", quantity: 3, title: "Keyboard" },
  ]);
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].quantity, 4);
  assert.equal(result.byKey.get(JSON.stringify(["p-2", ""])).quantity, 2);
});

test("keeps product variants separate and preserves first-seen order", () => {
  const rows = mergeCartItems(
    [{ productId: "p-1", variantId: "black", quantity: 1 }],
    [{ productId: "p-1", variantId: "white", quantity: 2 }]
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].variantId, "black");
  assert.equal(rows[1].variantId, "white");
});

test("does not mutate source cart rows", () => {
  const original = [{ productId: "p-1", quantity: 1 }];
  const snapshot = structuredClone(original);
  mergeCartItems(original, [{ productId: "p-1", quantity: 2 }]);
  assert.deepEqual(original, snapshot);
});

test("rejects missing product IDs and invalid quantities", () => {
  assert.throws(() => indexCartItems([{ quantity: 1 }]), /product ID/);
  assert.throws(() => indexCartItems([{ productId: "p-1", quantity: 0 }]), /positive safe integer/);
});

test("rejects unsafe combined quantities", () => {
  assert.throws(() => indexCartItems([
    { productId: "p-1", quantity: Number.MAX_SAFE_INTEGER },
    { productId: "p-1", quantity: 1 },
  ]), /safe integer limit/);
});
