const test = require("node:test");
const assert = require("node:assert/strict");
const { canTransitionOrderStatus } = require("../utils/orderStatus");

test("order status transitions allow only forward fulfillment or cancellation before shipment", () => {
  assert.equal(canTransitionOrderStatus("Pending", "Confirmed"), true);
  assert.equal(canTransitionOrderStatus("Pending", "Cancelled"), true);
  assert.equal(canTransitionOrderStatus("Confirmed", "Shipped"), true);
  assert.equal(canTransitionOrderStatus("Confirmed", "Cancelled"), true);
  assert.equal(canTransitionOrderStatus("Shipped", "Delivered"), true);
  assert.equal(canTransitionOrderStatus("Pending", "Pending"), true);
  assert.equal(canTransitionOrderStatus("Delivered", "Delivered"), true);
  assert.equal(canTransitionOrderStatus("Cancelled", "Cancelled"), true);
});

test("order status transitions reject backwards, skipped, and terminal-state changes", () => {
  assert.equal(canTransitionOrderStatus("Delivered", "Shipped"), false);
  assert.equal(canTransitionOrderStatus("Delivered", "Cancelled"), false);
  assert.equal(canTransitionOrderStatus("Cancelled", "Pending"), false);
  assert.equal(canTransitionOrderStatus("Shipped", "Cancelled"), false);
  assert.equal(canTransitionOrderStatus("Pending", "Delivered"), false);
  assert.equal(canTransitionOrderStatus("Confirmed", "Delivered"), false);
  assert.equal(canTransitionOrderStatus("Unknown", "Pending"), false);
});
