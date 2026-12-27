"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { canTransitionOrderStatus } = require("./orderStatus");

test("allows only forward order progress and cancellation before shipment", () => {
  assert.equal(canTransitionOrderStatus("Pending", "Confirmed"), true);
  assert.equal(canTransitionOrderStatus("Confirmed", "Shipped"), true);
  assert.equal(canTransitionOrderStatus("Shipped", "Delivered"), true);
  assert.equal(canTransitionOrderStatus("Pending", "Cancelled"), true);
  assert.equal(canTransitionOrderStatus("Confirmed", "Cancelled"), true);
});

test("prevents moving an order backwards or changing terminal states", () => {
  assert.equal(canTransitionOrderStatus("Delivered", "Pending"), false);
  assert.equal(canTransitionOrderStatus("Delivered", "Cancelled"), false);
  assert.equal(canTransitionOrderStatus("Cancelled", "Confirmed"), false);
  assert.equal(canTransitionOrderStatus("Shipped", "Cancelled"), false);
  assert.equal(canTransitionOrderStatus("Pending", "Shipped"), false);
});

test("treats repeating the current status as an idempotent update", () => {
  assert.equal(canTransitionOrderStatus("Pending", "Pending"), true);
  assert.equal(canTransitionOrderStatus("Delivered", "Delivered"), true);
  assert.equal(canTransitionOrderStatus("Unknown", "Unknown"), true);
  assert.equal(canTransitionOrderStatus("Unknown", "Pending"), false);
});
