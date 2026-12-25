"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { allowedPreviousStatuses } = require("./orderStatus");

test("allows only forward fulfilment transitions", () => {
  assert.deepEqual(allowedPreviousStatuses("Confirmed"), ["Pending"]);
  assert.deepEqual(allowedPreviousStatuses("Shipped"), ["Confirmed"]);
  assert.deepEqual(allowedPreviousStatuses("Delivered"), ["Shipped"]);
});

test("allows cancellation only before shipment", () => {
  assert.deepEqual(allowedPreviousStatuses("Cancelled"), ["Pending", "Confirmed"]);
});

test("rejects unknown statuses and transitions to Pending", () => {
  assert.equal(allowedPreviousStatuses("Pending"), null);
  assert.equal(allowedPreviousStatuses("Returned"), null);
  assert.equal(allowedPreviousStatuses("cancelled"), null);
});
