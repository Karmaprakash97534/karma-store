"use strict";

const crypto = require("node:crypto");
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  verifyCheckoutSignature,
  verifyWebhookSignature,
} = require("./razorpay");

const secret = "local-test-secret";

test("verifies Razorpay checkout signatures for the matching order and payment", () => {
  const orderId = "order_test_123";
  const paymentId = "pay_test_456";
  const signature = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  assert.equal(verifyCheckoutSignature(orderId, paymentId, signature, secret), true);
  assert.equal(verifyCheckoutSignature(orderId, "pay_other", signature, secret), false);
  assert.equal(verifyCheckoutSignature(orderId, paymentId, "invalid", secret), false);
});

test("verifies a webhook against the exact raw request body", () => {
  const body = Buffer.from('{"event":"payment.captured"}');
  const signature = crypto.createHmac("sha256", secret).update(body).digest("hex");

  assert.equal(verifyWebhookSignature(body, signature, secret), true);
  assert.equal(verifyWebhookSignature(Buffer.from("{}"), signature, secret), false);
  assert.equal(verifyWebhookSignature("not a buffer", signature, secret), false);
});
