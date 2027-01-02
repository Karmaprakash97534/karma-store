"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const PaymentAttempt = require("../models/PaymentAttempt");
const { reconcileUnknownRazorpayOrders } = require("../reconcileRazorpayAttempts");

test("aged unknown Razorpay attempts are persisted in the manual-review queue", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI is required");
  const previous = {
    mongo: process.env.MONGODB_URI,
    keyId: process.env.RAZORPAY_KEY_ID,
    keySecret: process.env.RAZORPAY_KEY_SECRET,
  };
  const realFetch = global.fetch;
  const id = new mongoose.Types.ObjectId();
  process.env.MONGODB_URI = uri;
  process.env.RAZORPAY_KEY_ID = "rzp_test_dummykey";
  process.env.RAZORPAY_KEY_SECRET = "dummy-secret-for-tests-only";
  global.fetch = async () => new Response(JSON.stringify({ items: [] }), { status: 200 });

  try {
    await mongoose.connect(uri);
    await PaymentAttempt.create({
      _id: id,
      orderId: new mongoose.Types.ObjectId(),
      razorpayReceipt: `review-${id}`,
      amountPaise: 19900,
      currency: "INR",
      idempotencyKey: `review-test-${id}`,
      expiresAt: new Date(),
      status: "CREATED",
      failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN",
      createdAt: new Date(Date.now() - 60 * 60 * 1000),
    });
    // Reuse the active MongoDB connection instead of creating another client pool.
    const summary = await reconcileUnknownRazorpayOrders();
    assert.equal(summary.needsReview, 1);
    const saved = await PaymentAttempt.findById(id).lean();
    assert.equal(saved.status, "CREATED");
    assert.equal(saved.failureCode, "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN");
    assert.equal(saved.reconciliation.status, "REQUIRED");
    assert.equal(saved.reconciliation.reason, "PROVIDER_ORDER_NOT_FOUND");
  } finally {
    if (mongoose.connection.readyState === 0) await mongoose.connect(uri);
    await PaymentAttempt.deleteOne({ _id: id });
    await mongoose.disconnect();
    global.fetch = realFetch;
    if (previous.mongo === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = previous.mongo;
    if (previous.keyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = previous.keyId;
    if (previous.keySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previous.keySecret;
  }
});


test("worker links a timeout-created attempt only when receipt, amount, currency and both notes match", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI is required");
  const previous = {
    mongo: process.env.MONGODB_URI,
    keyId: process.env.RAZORPAY_KEY_ID,
    keySecret: process.env.RAZORPAY_KEY_SECRET,
  };
  const realFetch = global.fetch;
  const id = new mongoose.Types.ObjectId();
  const orderId = new mongoose.Types.ObjectId();
  const receipt = `kv-${String(id).slice(-24)}`;
  process.env.MONGODB_URI = uri;
  process.env.RAZORPAY_KEY_ID = "rzp_test_dummykey";
  process.env.RAZORPAY_KEY_SECRET = "dummy-secret-for-tests-only";
  global.fetch = async () => new Response(JSON.stringify({
    items: [{
      id: "order_recovered_from_timeout",
      receipt,
      amount: 19900,
      currency: "INR",
      notes: { paymentAttemptId: String(id), karvioOrderId: String(orderId) },
    }],
  }), { status: 200 });

  try {
    await mongoose.connect(uri);
    await PaymentAttempt.create({
      _id: id,
      orderId,
      razorpayReceipt: receipt,
      amountPaise: 19900,
      currency: "INR",
      idempotencyKey: `timeout-test-${id}`,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      status: "CREATED",
      failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN",
    });
    const summary = await reconcileUnknownRazorpayOrders();
    assert.equal(summary.linked, 1);
    const saved = await PaymentAttempt.findById(id).lean();
    assert.equal(saved.razorpayOrderId, "order_recovered_from_timeout");
    assert.equal(saved.failureCode, null);
  } finally {
    if (mongoose.connection.readyState === 0) await mongoose.connect(uri);
    await PaymentAttempt.deleteOne({ _id: id });
    await mongoose.disconnect();
    global.fetch = realFetch;
    if (previous.mongo === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = previous.mongo;
    if (previous.keyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = previous.keyId;
    if (previous.keySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previous.keySecret;
  }
});


test("worker rejects a provider order when either reconciliation note does not match", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI is required");
  const previous = {
    mongo: process.env.MONGODB_URI,
    keyId: process.env.RAZORPAY_KEY_ID,
    keySecret: process.env.RAZORPAY_KEY_SECRET,
  };
  const realFetch = global.fetch;
  const id = new mongoose.Types.ObjectId();
  const orderId = new mongoose.Types.ObjectId();
  const receipt = `kv-${String(id).slice(-24)}`;
  process.env.MONGODB_URI = uri;
  process.env.RAZORPAY_KEY_ID = "rzp_test_dummykey";
  process.env.RAZORPAY_KEY_SECRET = "dummy-secret-for-tests-only";
  global.fetch = async () => new Response(JSON.stringify({
    items: [{
      id: "order_wrong_note",
      receipt,
      amount: 19900,
      currency: "INR",
      notes: { paymentAttemptId: String(id), karvioOrderId: String(new mongoose.Types.ObjectId()) },
    }],
  }), { status: 200 });

  try {
    await mongoose.connect(uri);
    await PaymentAttempt.create({
      _id: id,
      orderId,
      razorpayReceipt: receipt,
      amountPaise: 19900,
      currency: "INR",
      idempotencyKey: `wrong-note-test-${id}`,
      // Unique test-only value avoids null collisions in the unique sparse provider-payment index.
      razorpayPaymentId: `test-unlinked-${id}`,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      status: "CREATED",
      failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN",
    });
    const summary = await reconcileUnknownRazorpayOrders();
    assert.equal(summary.invalid, 1);
    assert.equal(summary.linked, 0);
    const saved = await PaymentAttempt.findById(id).lean();
    assert.equal(saved.razorpayOrderId, null);
    assert.equal(saved.failureCode, "PROVIDER_RECEIPT_MATCH_INVALID");
  } finally {
    if (mongoose.connection.readyState === 0) await mongoose.connect(uri);
    await PaymentAttempt.deleteOne({ _id: id });
    await mongoose.disconnect();
    global.fetch = realFetch;
    if (previous.mongo === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = previous.mongo;
    if (previous.keyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = previous.keyId;
    if (previous.keySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previous.keySecret;
  }
});
