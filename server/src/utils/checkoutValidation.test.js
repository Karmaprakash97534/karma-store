const test = require("node:test");
const assert = require("node:assert/strict");
const {
  validateAndAggregateCartItems,
  calculateOrderTotals,
} = require("./checkoutValidation");

const validId = (id) => typeof id === "string" && /^[a-f0-9]{24}$/i.test(id);
const idA = "507f1f77bcf86cd799439011";
const idB = "507f191e810c19729de860ea";

test("aggregates duplicate product rows before stock checks", () => {
  const result = validateAndAggregateCartItems([
    { productId: idA, quantity: 2, size: "M" },
    { productId: idA, quantity: 3, size: "L" },
    { productId: idB, quantity: 1, size: "S" },
  ], validId);
  assert.equal(result.error, undefined);
  assert.equal(result.stockTotals.get(idA), 5);
  assert.equal(result.stockTotals.get(idB), 1);
});

test("rejects empty, oversized and non-array carts", () => {
  assert.match(validateAndAggregateCartItems([], validId).error, /valid products/);
  assert.match(validateAndAggregateCartItems(null, validId).error, /valid products/);
  assert.match(validateAndAggregateCartItems(Array(51).fill({ productId: idA, quantity: 1, size: "M" }), validId).error, /valid products/);
});

test("rejects malformed product IDs, quantities, and sizes", () => {
  for (const item of [
    null,
    { productId: "bad-id", quantity: 1, size: "M" },
    { productId: idA, quantity: 0, size: "M" },
    { productId: idA, quantity: 1.5, size: "M" },
    { productId: idA, quantity: 1, size: " " },
  ]) {
    assert.match(validateAndAggregateCartItems([item], validId).error, /details galat/);
  }
});

test("rejects duplicate rows whose aggregated quantity exceeds safe integer range", () => {
  const result = validateAndAggregateCartItems([
    { productId: idA, quantity: Number.MAX_SAFE_INTEGER, size: "M" },
    { productId: idA, quantity: 1, size: "L" },
  ], validId);
  assert.match(result.error, /quantity limit/);
});

test("rejects invalid and overflowing server-side order totals", () => {
  assert.match(calculateOrderTotals([]).error, /valid products/);
  assert.match(calculateOrderTotals([{ price: -1, quantity: 1 }]).error, /price|quantity/);
  assert.match(calculateOrderTotals([{ price: 10, quantity: 1.5 }]).error, /price|quantity/);
  assert.match(calculateOrderTotals([{ price: Number.MAX_VALUE, quantity: 2 }]).error, /total limit/);
});

test("calculates totals from server-loaded order item prices", () => {
  // Client-supplied price is intentionally absent: route builds these values from Product records.
  assert.deepEqual(calculateOrderTotals([{ price: 1000, quantity: 2 }]), {
    subtotal: 2000, shippingFee: 0, total: 2000,
  });
});

test("applies shipping fee below the free-shipping threshold", () => {
  assert.deepEqual(calculateOrderTotals([{ price: 500, quantity: 2 }]), {
    subtotal: 1000, shippingFee: 99, total: 1099,
  });
});

test("free shipping begins exactly at 1999", () => {
  assert.deepEqual(calculateOrderTotals([{ price: 1999, quantity: 1 }]), {
    subtotal: 1999, shippingFee: 0, total: 1999,
  });
});

test("rejects a single cart quantity outside the safe integer range", () => {
  const result = validateAndAggregateCartItems([
    { productId: idA, quantity: Number.MAX_SAFE_INTEGER + 1, size: "M" },
  ], validId);
  assert.match(result.error, /quantity limit/i);
});

test("aggregates duplicate product IDs regardless of selected size", () => {
  const result = validateAndAggregateCartItems([
    { productId: idA, quantity: 2, size: "M" },
    { productId: idA, quantity: 1, size: "L" },
  ], validId);
  assert.equal(result.error, undefined);
  assert.equal(result.stockTotals.get(idA), 3);
  assert.equal(result.stockTotals.size, 1);
});

test("rejects whitespace-only sizes and non-string sizes", () => {
  for (const size of ["   ", 42, null]) {
    const result = validateAndAggregateCartItems([
      { productId: idA, quantity: 1, size },
    ], validId);
    assert.match(result.error, /details galat/i);
  }
});

test("enforces the maximum cart row count boundary", () => {
  const fiftyItems = Array.from({ length: 50 }, (_, index) => ({
    productId: index % 2 === 0 ? idA : idB,
    quantity: 1,
    size: "M",
  }));
  assert.equal(validateAndAggregateCartItems(fiftyItems, validId).error, undefined);
  assert.match(validateAndAggregateCartItems([...fiftyItems, fiftyItems[0]], validId).error, /valid products/i);
});
