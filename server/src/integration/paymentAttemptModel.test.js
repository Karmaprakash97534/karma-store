const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const PaymentAttempt = require("../models/PaymentAttempt");

function validAttempt(overrides = {}) {
  return new PaymentAttempt({
    orderId: new mongoose.Types.ObjectId(),
    amountPaise: 129900,
    idempotencyKey: "checkout-attempt-123",
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    ...overrides,
  });
}

test("accepts a valid INR Razorpay payment attempt", async () => {
  const attempt = validAttempt();
  await attempt.validate();
  assert.equal(attempt.provider, "razorpay");
  assert.equal(attempt.status, "CREATED");
  assert.equal(attempt.currency, "INR");
  assert.deepEqual(attempt.webhookEventIds, []);
});

test("rejects invalid amount, currency, provider and status", async () => {
  for (const overrides of [
    { amountPaise: 0 },
    { amountPaise: 12.5 },
    { amountPaise: Number.MAX_SAFE_INTEGER + 1 },
    { currency: "USD" },
    { provider: "other" },
    { status: "PAID" },
  ]) {
    await assert.rejects(validAttempt(overrides).validate());
  }
});

test("requires local order, idempotency key and expiry", async () => {
  await assert.rejects(validAttempt({ orderId: null }).validate());
  await assert.rejects(validAttempt({ idempotencyKey: "" }).validate());
  await assert.rejects(validAttempt({ expiresAt: null }).validate());
});

test("limits idempotency key and provider failure code lengths", async () => {
  await assert.rejects(
    validAttempt({ idempotencyKey: "x".repeat(129) }).validate()
  );
  await assert.rejects(
    validAttempt({ failureCode: "x".repeat(81) }).validate()
  );
});


test("stores a bounded provider receipt for recovery after an uncertain API outcome", async () => {
  const attempt = validAttempt({ razorpayReceipt: "kv-507f1f77bcf86cd799439011" });
  await attempt.validate();
  assert.equal(attempt.razorpayReceipt, "kv-507f1f77bcf86cd799439011");
  await assert.rejects(
    validAttempt({ razorpayReceipt: "r".repeat(41) }).validate()
  );
});
