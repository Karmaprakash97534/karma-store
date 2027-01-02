"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Order = require("../models/Order");
const PaymentAttempt = require("../models/PaymentAttempt");
const razorpayRoutes = require("../routes/razorpayRoutes");
const { reconcileUnknownRazorpayOrders } = require("../reconcileRazorpayAttempts");

function postJson(url, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const request = http.request(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
    }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        try {
          resolve({ status: response.statusCode, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) });
        } catch (error) {
          reject(error);
        }
      });
    });
    request.on("error", reject);
    request.end(JSON.stringify(body));
  });
}

test("checkout timeout is recovered by the reconciliation worker without releasing reserved stock", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI replica-set MongoDB service");
  const previous = {
    mongo: process.env.MONGODB_URI,
    keyId: process.env.RAZORPAY_KEY_ID,
    keySecret: process.env.RAZORPAY_KEY_SECRET,
    mode: process.env.RAZORPAY_MODE,
    fetch: global.fetch,
  };
  const suffix = `${process.pid}-${Date.now()}`;
  const idempotencyKey = `worker-integration-${suffix}`;
  const keyId = "rzp_test_karvioCI123";
  const keySecret = "karvio-ci-payment-secret";
  process.env.MONGODB_URI = uri;
  process.env.RAZORPAY_KEY_ID = keyId;
  process.env.RAZORPAY_KEY_SECRET = keySecret;
  process.env.RAZORPAY_MODE = "test";

  let product;
  let orderId;
  let attemptId;
  let server;
  await mongoose.connect(uri);

  const app = express();
  app.use(express.json());
  app.use("/api/v1/payments/razorpay", razorpayRoutes);
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const url = `http://127.0.0.1:${server.address().port}/api/v1/payments/razorpay/orders`;

  const body = {
    customerName: "KARVIO Worker Integration Test",
    phone: "9876543210",
    shippingAddress: "Test Street",
    city: "Hyderabad",
    state: "Telangana",
    pincode: "500001",
    items: [],
  };

  try {
    product = await Product.create({
      name: "Checkout worker integration product",
      slug: `checkout-worker-integration-${suffix}`,
      category: "Testing",
      price: 125,
      stock: 5,
      sizes: ["M"],
      active: true,
    });
    body.items = [{ productId: String(product._id), quantity: 1, size: "M" }];

    let createCalls = 0;
    let lookupCalls = 0;
    global.fetch = async (requestUrl, options = {}) => {
      const parsed = new URL(requestUrl);
      if (options.method === "POST") {
        createCalls += 1;
        assert.equal(parsed.hostname, "api.razorpay.com");
        // Simulate the network timing out after Razorpay may have accepted the order.
        throw new Error("simulated response timeout after provider acceptance");
      }

      lookupCalls += 1;
      assert.equal(options.method, "GET");
      const receipt = parsed.searchParams.get("receipt");
      const savedAttempt = await PaymentAttempt.findOne({ idempotencyKey }).lean();
      assert.ok(savedAttempt, "checkout must persist the attempt before provider order creation");
      assert.equal(receipt, savedAttempt.razorpayReceipt);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          items: [{
            id: "order_worker_recovered_" + suffix,
            amount: savedAttempt.amountPaise,
            currency: savedAttempt.currency,
            receipt,
            notes: {
              paymentAttemptId: String(savedAttempt._id),
              karvioOrderId: String(savedAttempt.orderId),
            },
          }],
        }),
      };
    };

    const checkout = await postJson(url, body, { "Idempotency-Key": idempotencyKey });
    assert.equal(checkout.status, 503);
    assert.equal(checkout.body.code, "CHECKOUT_OUTCOME_UNKNOWN");
    assert.equal(createCalls, 1);

    const attempt = await PaymentAttempt.findOne({ idempotencyKey }).lean();
    assert.ok(attempt);
    attemptId = attempt._id;
    orderId = attempt.orderId;
    assert.equal(attempt.failureCode, "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN");
    assert.equal(attempt.razorpayOrderId, null);

    const pendingOrder = await Order.findById(orderId).lean();
    assert.equal(pendingOrder.status, "Pending");
    assert.equal(pendingOrder.paymentStatus, "PENDING");
    assert.equal(await Product.findById(product._id).then((saved) => saved.stock), 4,
      "checkout must reserve one unit before the provider request");

    const summary = await reconcileUnknownRazorpayOrders({ attemptIds: [attemptId] });
    assert.equal(summary.examined, 1);
    assert.equal(summary.linked, 1);
    assert.equal(summary.invalid, 0);
    assert.equal(lookupCalls, 1);

    const recovered = await PaymentAttempt.findById(attemptId).lean();
    assert.equal(recovered.razorpayOrderId, "order_worker_recovered_" + suffix);
    assert.equal(recovered.failureCode, null);
    assert.equal((await Order.findById(orderId).lean()).paymentStatus, "PENDING");
    assert.equal((await Product.findById(product._id)).stock, 4,
      "worker recovery must preserve the original stock reservation without decrementing or restocking again");
  } finally {
    global.fetch = previous.fetch;
    if (server) await new Promise((resolve) => server.close(resolve));
    if (attemptId) await PaymentAttempt.deleteOne({ _id: attemptId });
    if (orderId) await Order.deleteOne({ _id: orderId });
    if (product) await Product.deleteOne({ _id: product._id });
    await mongoose.disconnect();
    if (previous.mongo === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = previous.mongo;
    if (previous.keyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = previous.keyId;
    if (previous.keySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previous.keySecret;
    if (previous.mode === undefined) delete process.env.RAZORPAY_MODE;
    else process.env.RAZORPAY_MODE = previous.mode;
  }
});
