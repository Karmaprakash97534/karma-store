"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateCheckoutPayload } = require("./validateCheckoutPayload");

const validPayload = {
  customerName: "Prakash",
  phone: "9876543210",
  shippingAddress: "12 Main Road",
  city: "Hyderabad",
  state: "Telangana",
  pincode: "500001",
  items: [{ productId: "507f1f77bcf86cd799439011", quantity: 1, size: "M" }],
};

test("accepts and normalizes a valid checkout payload", () => {
  const result = validateCheckoutPayload({
    ...validPayload,
    customerName: "  Prakash  ",
    shippingAddress: "  12 Main Road  ",
    items: [{ ...validPayload.items[0], size: " M " }],
  });
  assert.equal(result.error, undefined);
  assert.equal(result.value.customerName, "Prakash");
  assert.equal(result.value.shippingAddress, "12 Main Road");
  assert.equal(result.value.items[0].size, "M");
  const uppercaseId = validPayload.items[0].productId.toUpperCase();
  const uppercaseResult = validateCheckoutPayload({ ...validPayload, items: [{ ...validPayload.items[0], productId: uppercaseId }] });
  assert.equal(uppercaseResult.value.items[0].productId, validPayload.items[0].productId);
});

test("rejects non-object request bodies and malformed customer field types", () => {
  assert.ok(validateCheckoutPayload(null).error);
  assert.ok(validateCheckoutPayload("invalid").error);
  assert.ok(validateCheckoutPayload({ ...validPayload, customerName: 123 }).error);
  assert.ok(validateCheckoutPayload({ ...validPayload, shippingAddress: {} }).error);
  assert.ok(validateCheckoutPayload({ ...validPayload, city: ["Hyderabad"] }).error);
  assert.ok(validateCheckoutPayload({ ...validPayload, state: null }).error);
});

test("rejects invalid mobile numbers and PIN codes", () => {
  assert.match(validateCheckoutPayload({ ...validPayload, phone: "1234567890" }).error, /mobile/i);
  assert.match(validateCheckoutPayload({ ...validPayload, phone: "987654321" }).error, /mobile/i);
  assert.match(validateCheckoutPayload({ ...validPayload, pincode: "50001" }).error, /PIN/i);
  assert.match(validateCheckoutPayload({ ...validPayload, pincode: "50A001" }).error, /PIN/i);
});

test("rejects overlong customer fields", () => {
  assert.match(validateCheckoutPayload({
    ...validPayload,
    shippingAddress: "x".repeat(301),
  }).error, /maximum length/i);
});

test("rejects null, array, and malformed cart rows without throwing", () => {
  for (const item of [null, undefined, [], "bad", 12]) {
    const result = validateCheckoutPayload({ ...validPayload, items: [item] });
    assert.ok(result.error, `expected invalid cart row to be rejected: ${String(item)}`);
  }
});

test("rejects invalid product ids, quantities, and sizes", () => {
  assert.ok(validateCheckoutPayload({
    ...validPayload,
    items: [{ ...validPayload.items[0], productId: "not-an-id" }],
  }).error);
  assert.ok(validateCheckoutPayload({
    ...validPayload,
    items: [{ ...validPayload.items[0], quantity: 0 }],
  }).error);
  assert.ok(validateCheckoutPayload({
    ...validPayload,
    items: [{ ...validPayload.items[0], size: "x".repeat(41) }],
  }).error);
});

test("rejects empty and oversized carts", () => {
  assert.ok(validateCheckoutPayload({ ...validPayload, items: [] }).error);
  assert.ok(validateCheckoutPayload({
    ...validPayload,
    items: Array.from({ length: 51 }, () => validPayload.items[0]),
  }).error);
});
