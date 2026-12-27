"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateCheckoutCustomer } = require("./checkoutValidation");

const validInput = {
  customerName: "  Prakash Kumar  ",
  phone: "9876543210",
  shippingAddress: "  12 Main Road  ",
  city: " Hyderabad ",
  state: " Telangana ",
  pincode: "500001",
};

test("normalizes valid checkout customer details", () => {
  const result = validateCheckoutCustomer(validInput);
  assert.equal(result.error, undefined);
  assert.deepEqual(result.value, {
    customerName: "Prakash Kumar",
    phone: "9876543210",
    shippingAddress: "12 Main Road",
    city: "Hyderabad",
    state: "Telangana",
    pincode: "500001",
  });
});

test("rejects non-string text fields instead of throwing", () => {
  const result = validateCheckoutCustomer({ ...validInput, customerName: 123 });
  assert.match(result.error, /saari details/i);
});

test("rejects invalid phone and postal codes", () => {
  assert.match(validateCheckoutCustomer({ ...validInput, phone: "12345" }).error, /mobile/i);
  assert.match(validateCheckoutCustomer({ ...validInput, pincode: "12AB56" }).error, /PIN/i);
});

test("rejects overlong checkout fields", () => {
  assert.match(validateCheckoutCustomer({ ...validInput, shippingAddress: "x".repeat(301) }).error, /maximum length/i);
});

test("accepts numeric phone and pincode values after normalization", () => {
  const result = validateCheckoutCustomer({ ...validInput, phone: 9876543210, pincode: 500001 });
  assert.equal(result.error, undefined);
  assert.equal(result.value.phone, "9876543210");
  assert.equal(result.value.pincode, "500001");
});
