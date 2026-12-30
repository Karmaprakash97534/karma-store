const test = require("node:test");
const assert = require("node:assert/strict");
const {
  percentToBasisPoints,
  validatePolicySnapshot,
  calculateCommissionPaise,
} = require("./sellerCommissionPolicy");

test("commission percentages convert to integer basis points", () => {
  assert.equal(percentToBasisPoints(0), 0);
  assert.equal(percentToBasisPoints(2.5), 250);
  assert.equal(percentToBasisPoints(100), 10000);
});

test("commission percentage rejects invalid precision and range", () => {
  for (const value of [-0.01, 100.01, 1.234, Number.NaN, Infinity]) {
    assert.throws(() => percentToBasisPoints(value), RangeError);
  }
});

test("policy snapshot requires a positive version, valid rate, date and admin actor", () => {
  const policy = {
    version: 1,
    commissionRateBps: 250,
    effectiveFrom: new Date("2026-12-30T00:00:00.000Z"),
    createdByAdminId: "admin-123",
  };
  assert.equal(validatePolicySnapshot(policy), true);
  assert.throws(() => validatePolicySnapshot({ ...policy, version: 0 }), TypeError);
  assert.throws(() => validatePolicySnapshot({ ...policy, commissionRateBps: 10001 }), RangeError);
  assert.throws(() => validatePolicySnapshot({ ...policy, effectiveFrom: "not-a-date" }), TypeError);
  assert.throws(() => validatePolicySnapshot({ ...policy, createdByAdminId: " " }), TypeError);
});

test("commission calculation uses integer paise and half-up rounding", () => {
  assert.equal(calculateCommissionPaise(10000, 250), 250);
  assert.equal(calculateCommissionPaise(101, 5000), 51);
  assert.equal(calculateCommissionPaise(0, 10000), 0);
});

test("commission calculation rejects unsafe money and invalid rates", () => {
  assert.throws(() => calculateCommissionPaise(-1, 100), RangeError);
  assert.throws(() => calculateCommissionPaise(1.5, 100), RangeError);
  assert.throws(() => calculateCommissionPaise(Number.MAX_SAFE_INTEGER + 1, 100), RangeError);
  assert.throws(() => calculateCommissionPaise(100, 10001), RangeError);
});
