const test = require("node:test");
const assert = require("node:assert/strict");
const { canTransitionOrderStatus } = require("./orderStatus");

test("order fulfillment follows safe forward-only transitions", () => {
  assert.equal(canTransitionOrderStatus("Pending", "Confirmed"), true);
  assert.equal(canTransitionOrderStatus("Pending", "Cancelled"), true);
  assert.equal(canTransitionOrderStatus("Confirmed", "Shipped"), true);
  assert.equal(canTransitionOrderStatus("Confirmed", "Cancelled"), true);
  assert.equal(canTransitionOrderStatus("Shipped", "Delivered"), true);
  assert.equal(canTransitionOrderStatus("Shipped", "Cancelled"), false);
  assert.equal(canTransitionOrderStatus("Delivered", "Cancelled"), false);
  assert.equal(canTransitionOrderStatus("Delivered", "Pending"), false);
  assert.equal(canTransitionOrderStatus("Cancelled", "Confirmed"), false);
  assert.equal(canTransitionOrderStatus("Pending", "Pending"), true);
  assert.equal(canTransitionOrderStatus("unknown", "Delivered"), false);
});
