import test from "node:test";
import assert from "node:assert/strict";
import { addCartItem, normalizeCartItems, updateCartQuantity } from "./cart.js";

const product = { _id: "p1", name: "Test Hoodie", price: 499, stock: 3, image: "https://example.com/hoodie.jpg" };

test("adds a product and merges same product-size rows", () => {
  const first = addCartItem([], product, "M");
  const second = addCartItem(first.items, product, "M");
  assert.equal(first.items.length, 1);
  assert.equal(second.items[0].quantity, 2);
  assert.equal(second.items[0].key, "p1-M");
});

test("prevents adding beyond available stock", () => {
  const full = addCartItem(addCartItem([], product, "M", 2).items, product, "M", 2);
  assert.equal(full.added, false);
  assert.equal(full.reason, "stock-limit");
  assert.equal(full.items[0].quantity, 2);
});

test("updates quantity safely and removes an item at zero", () => {
  const start = addCartItem([], product, "M", 2).items;
  assert.equal(updateCartQuantity(start, "p1-M", 1)[0].quantity, 3);
  assert.equal(updateCartQuantity(start, "p1-M", -1)[0].quantity, 1);
  assert.deepEqual(updateCartQuantity(addCartItem([], product, "M").items, "p1-M", -1), []);
});

test("cleans malformed saved cart entries and clamps quantities to stock", () => {
  const cleaned = normalizeCartItems([
    null,
    { productId: "bad", name: "Bad", price: "x", quantity: 2 },
    { productId: "p1", name: "Test Hoodie", price: 499, quantity: 8, stock: 3, size: "M" },
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].quantity, 3);
});

test("does not add products with zero or invalid stock", () => {
  assert.equal(addCartItem([], { ...product, stock: 0 }).reason, "out-of-stock");
  assert.equal(addCartItem([], { ...product, stock: "unknown" }).reason, "out-of-stock");
});
