"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { validateApplication } = require("./sellerValidation");

const valid = {
  businessName: "KARVIO Fashion",
  ownerName: "Test Seller",
  email: "SELLER@example.com",
  phone: "98765 43210",
  gstin: "",
  businessAddress: "Hyderabad, Telangana",
};

test("normalizes valid seller application fields", () => {
  const result = validateApplication(valid);
  assert.equal(result.error, undefined);
  assert.equal(result.value.email, "seller@example.com");
  assert.equal(result.value.phone, "9876543210");
});

test("rejects missing business and owner names", () => {
  assert.match(validateApplication({ ...valid, businessName: " " }).error, /Business name/);
  assert.match(validateApplication({ ...valid, ownerName: "" }).error, /Owner name/);
});

test("rejects invalid email and Indian mobile number", () => {
  assert.match(validateApplication({ ...valid, email: "not-an-email" }).error, /email/);
  assert.match(validateApplication({ ...valid, phone: "1234567890" }).error, /mobile/);
});

test("accepts an omitted GSTIN and rejects malformed GSTIN", () => {
  assert.equal(validateApplication({ ...valid, gstin: "" }).error, undefined);
  assert.match(validateApplication({ ...valid, gstin: "BADGST" }).error, /GSTIN/);
});

test("rejects missing or oversized business address", () => {
  assert.match(validateApplication({ ...valid, businessAddress: " " }).error, /address/);
  assert.match(validateApplication({ ...valid, businessAddress: "x".repeat(501) }).error, /address/);
});

test("enforces documented maximum field lengths", () => {
  assert.match(validateApplication({ ...valid, businessName: "b".repeat(121) }).error, /Business name/);
  assert.match(validateApplication({ ...valid, ownerName: "o".repeat(101) }).error, /Owner name/);
  assert.match(validateApplication({ ...valid, email: "a".repeat(249) + "@b.com" }).error, /email/);
});
