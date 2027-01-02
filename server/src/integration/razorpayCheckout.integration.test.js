"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const Product = require("../models/Product");
const PaymentAttempt = require("../models/PaymentAttempt");
const razorpayRoutes = require("../routes/razorpayRoutes");
const { createCheckoutSignature } = require("../utils/razorpaySecurity");

function postJson(url, body, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const request = http.request(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...extraHeaders },
    }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        try {
          resolve({
            status: response.statusCode,
            body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
          });
        } catch (error) {
          reject(error);
        }
      });
    });
    request.on("error", reject);
    request.end(JSON.stringify(body));
  });
}

test("Razorpay verify confirms only payable orders and reconciles late captures", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI replica-set MongoDB service");
  const previous = {
    keyId: process.env.RAZORPAY_KEY_ID,
    keySecret: process.env.RAZORPAY_KEY_SECRET,
    mode: process.env.RAZORPAY_MODE,
    fetch: global.fetch,
  };
  const keyId = "rzp_test_karvioCI123";
  const keySecret = "karvio-ci-payment-secret";
  process.env.RAZORPAY_KEY_ID = keyId;
  process.env.RAZORPAY_KEY_SECRET = keySecret;
  process.env.RAZORPAY_MODE = "test";
  await mongoose.connect(uri);

  const suffix = `${process.pid}-${Date.now()}`;
  const app = express();
  app.use(express.json());
  app.use("/api/v1/payments/razorpay", razorpayRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const url = `http://127.0.0.1:${server.address().port}/api/v1/payments/razorpay/verify`;

  global.fetch = async (requestUrl) => {
    const paymentId = decodeURIComponent(String(requestUrl).split("/").pop());
    const orderId = paymentId.includes("late") ? `order_late_${suffix}` : `order_live_${suffix}`;
    return {
      ok: true,
      json: async () => ({
        id: paymentId,
        order_id: orderId,
        amount: 12500,
        currency: "INR",
        status: "captured",
      }),
    };
  };

  const customer = {
    name: "KARVIO Checkout Test",
    phone: "9876543210",
    address: "Test Street",
    city: "Hyderabad",
    state: "Telangana",
    pincode: "500001",
  };
  const orderItems = [{
    productId: new mongoose.Types.ObjectId(),
    name: "Payment test product",
    price: 125,
    size: "M",
    quantity: 1,
  }];

  try {
    const liveOrder = await Order.create({
      customer, items: orderItems, subtotal: 125, shippingFee: 0, total: 125,
      paymentMethod: "Razorpay", paymentStatus: "PENDING", status: "Pending",
    });
    const liveAttempt = await PaymentAttempt.create({
      orderId: liveOrder._id, amountPaise: 12500,
      idempotencyKey: `verify-live-${suffix}`,
      razorpayOrderId: `order_live_${suffix}`,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    const livePaymentId = `pay_live_${suffix}`;
    const liveSignature = createCheckoutSignature({
      orderId: liveAttempt.razorpayOrderId, paymentId: livePaymentId, keySecret,
    });
    const liveResult = await postJson(url, {
      razorpay_order_id: liveAttempt.razorpayOrderId,
      razorpay_payment_id: livePaymentId,
      razorpay_signature: liveSignature,
    });
    assert.equal(liveResult.status, 200);
    assert.equal(liveResult.body.status, "CAPTURED");
    assert.equal((await PaymentAttempt.findById(liveAttempt._id)).status, "CAPTURED");
    const paidOrder = await Order.findById(liveOrder._id);
    assert.equal(paidOrder.paymentStatus, "PAID");
    assert.equal(paidOrder.status, "Confirmed");

    // A previously captured attempt must still authenticate every duplicate
    // callback, and it must never accept a different payment reference.
    const forgedDuplicate = await postJson(url, {
      razorpay_order_id: liveAttempt.razorpayOrderId,
      razorpay_payment_id: `pay_forged_${suffix}`,
      razorpay_signature: "0".repeat(64),
    });
    assert.equal(forgedDuplicate.status, 400);
    assert.equal((await PaymentAttempt.findById(liveAttempt._id)).razorpayPaymentId, livePaymentId);

    const differentPaymentId = `pay_other_${suffix}`;
    const differentPaymentSignature = createCheckoutSignature({
      orderId: liveAttempt.razorpayOrderId, paymentId: differentPaymentId, keySecret,
    });
    const conflictingDuplicate = await postJson(url, {
      razorpay_order_id: liveAttempt.razorpayOrderId,
      razorpay_payment_id: differentPaymentId,
      razorpay_signature: differentPaymentSignature,
    });
    assert.equal(conflictingDuplicate.status, 409);
    assert.equal((await PaymentAttempt.findById(liveAttempt._id)).razorpayPaymentId, livePaymentId);

    const lateOrder = await Order.create({
      customer, items: orderItems, subtotal: 125, shippingFee: 0, total: 125,
      paymentMethod: "Razorpay", paymentStatus: "FAILED", status: "Cancelled",
    });
    const lateAttempt = await PaymentAttempt.create({
      orderId: lateOrder._id, status: "EXPIRED", amountPaise: 12500,
      idempotencyKey: `verify-late-${suffix}`,
      razorpayOrderId: `order_late_${suffix}`,
      expiresAt: new Date(Date.now() - 60 * 1000),
    });
    const latePaymentId = `pay_late_${suffix}`;
    const lateSignature = createCheckoutSignature({
      orderId: lateAttempt.razorpayOrderId, paymentId: latePaymentId, keySecret,
    });
    const lateResult = await postJson(url, {
      razorpay_order_id: lateAttempt.razorpayOrderId,
      razorpay_payment_id: latePaymentId,
      razorpay_signature: lateSignature,
    });
    assert.equal(lateResult.status, 202);
    assert.equal(lateResult.body.status, "REFUND_PENDING");
    const reconciledAttempt = await PaymentAttempt.findById(lateAttempt._id).lean();
    assert.equal(reconciledAttempt.status, "REFUND_PENDING");
    assert.equal(reconciledAttempt.reconciliation.status, "REQUIRED");
    assert.equal(reconciledAttempt.reconciliation.providerPaymentId, latePaymentId);
    const cancelledOrder = await Order.findById(lateOrder._id);
    assert.equal(cancelledOrder.status, "Cancelled");
    assert.equal(cancelledOrder.paymentStatus, "REFUND_PENDING");

    const tampered = await postJson(url, {
      razorpay_order_id: liveAttempt.razorpayOrderId,
      razorpay_payment_id: `pay_tampered_${suffix}`,
      razorpay_signature: "0".repeat(64),
    });
    assert.equal(tampered.status, 400);
  } finally {
    global.fetch = previous.fetch;
    await new Promise((resolve) => server.close(resolve));
    const testOrderIds = await PaymentAttempt.distinct("orderId", {
      idempotencyKey: { $in: [`verify-live-${suffix}`, `verify-late-${suffix}`] },
    });
    await PaymentAttempt.deleteMany({ idempotencyKey: { $in: [`verify-live-${suffix}`, `verify-late-${suffix}`] } });
    await Order.deleteMany({ _id: { $in: testOrderIds } });
    await mongoose.disconnect();
    for (const [key, value] of [["RAZORPAY_KEY_ID", previous.keyId], ["RAZORPAY_KEY_SECRET", previous.keySecret], ["RAZORPAY_MODE", previous.mode]]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});


test("Razorpay retry reconciles one exact provider order without releasing stock or rotating the key", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI replica-set MongoDB service");
  const crypto = require("node:crypto");
  const previous = {
    keyId: process.env.RAZORPAY_KEY_ID,
    keySecret: process.env.RAZORPAY_KEY_SECRET,
    mode: process.env.RAZORPAY_MODE,
    fetch: global.fetch,
  };
  const keyId = "rzp_test_karvioCI123";
  const keySecret = "karvio-ci-payment-secret";
  process.env.RAZORPAY_KEY_ID = keyId;
  process.env.RAZORPAY_KEY_SECRET = keySecret;
  process.env.RAZORPAY_MODE = "test";
  await mongoose.connect(uri);

  const suffix = `${process.pid}-${Date.now()}`;
  const idempotencyKey = `reconcile-${suffix}`;
  const productId = new mongoose.Types.ObjectId();
  let product;
  let ambiguousProduct;
  const body = {
    customerName: "KARVIO Reconciliation Test",
    phone: "9876543210",
    shippingAddress: "Test Street",
    city: "Hyderabad",
    state: "Telangana",
    pincode: "500001",
    items: [{ productId: String(productId), quantity: 1, size: "M" }],
  };
  const normalized = {
    customerName: body.customerName.trim(),
    phone: body.phone.trim(),
    shippingAddress: body.shippingAddress.trim(),
    city: body.city.trim(),
    state: body.state.trim(),
    pincode: body.pincode.trim(),
    items: body.items.map((item) => ({
      productId: String(item.productId),
      quantity: item.quantity,
      size: item.size.trim(),
    })).sort((a, b) => a.productId.localeCompare(b.productId) || a.size.localeCompare(b.size)),
  };
  const requestFingerprint = crypto.createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
  let receipt;
  const app = express();
  app.use(express.json());
  app.use("/api/v1/payments/razorpay", razorpayRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const url = `http://127.0.0.1:${server.address().port}/api/v1/payments/razorpay/orders`;
  let lookupCount = 0;
  global.fetch = async (requestUrl, options) => {
    lookupCount += 1;
    assert.equal(options.method, "GET");
    const parsed = new URL(requestUrl);
    assert.equal(parsed.searchParams.get("receipt"), receipt);
    assert.equal(options.headers.Authorization, "Basic " + Buffer.from(keyId + ":" + keySecret).toString("base64"));
    return {
      ok: true,
      status: 200,
      json: async () => ({ items: [{
        id: "order_recovered_" + suffix,
        amount: 12500,
        currency: "INR",
        receipt,
        notes: { paymentAttemptId: String(attempt._id), karvioOrderId: String(order._id) },
      }] }),
    };
  };

  let order;
  let attempt;
  try {
    product = await Product.create({
      _id: productId,
      name: "Reconciliation reserved-stock product", slug: `reconciliation-stock-${suffix}`,
      category: "Testing", price: 125, stock: 9, sizes: ["M"], active: true,
    });
    // Mirror the atomic stock decrement performed by the real checkout route:
    // stock 9 -> 8 represents one unit already reserved for this pending order.
    const primaryReservation = await Product.updateOne(
      { _id: product._id, active: true, stock: { $gte: 1 } },
      { $inc: { stock: -1 } }
    );
    assert.equal(primaryReservation.modifiedCount, 1);
    assert.equal((await Product.findById(product._id)).stock, 8);
    order = await Order.create({
      customer: {
        name: body.customerName, phone: body.phone, address: body.shippingAddress,
        city: body.city, state: body.state, pincode: body.pincode,
      },
      items: [{
        productId: product._id, name: product.name, price: 125, size: "M", quantity: 1,
      }],
      subtotal: 125, shippingFee: 0, total: 125,
      paymentMethod: "Razorpay", paymentStatus: "PENDING", status: "Pending",
    });
    attempt = await PaymentAttempt.create({
      orderId: order._id, amountPaise: 12500, currency: "INR",
      idempotencyKey, requestFingerprint,
      failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN",
      status: "CREATED", expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    receipt = "kv-" + String(attempt._id).slice(-24);
    // The retry path reads the receipt from the persisted attempt. Mirror the
    // production invariant rather than keeping it only in this test's closure.
    await PaymentAttempt.updateOne({ _id: attempt._id }, { $set: { razorpayReceipt: receipt } });

    const first = await postJson(url, body, { "Idempotency-Key": idempotencyKey });
    assert.equal(first.status, 200);
    assert.equal(first.body.success, true);
    assert.equal(first.body.payment.orderId, "order_recovered_" + suffix);
    assert.equal(lookupCount, 1);

    const saved = await PaymentAttempt.findById(attempt._id).lean();
    assert.equal(saved.razorpayOrderId, "order_recovered_" + suffix);
    assert.equal(saved.failureCode, undefined);

    const retry = await postJson(url, body, { "Idempotency-Key": idempotencyKey });
    assert.equal(retry.status, 200);
    assert.equal(retry.body.payment.orderId, "order_recovered_" + suffix);
    assert.equal(lookupCount, 1, "a persisted provider order ID must prevent a second lookup");
    const unchangedOrder = await Order.findById(order._id).lean();
    assert.equal(unchangedOrder.status, "Pending");
    assert.equal(unchangedOrder.paymentStatus, "PENDING");
    assert.equal((await Product.findById(product._id)).stock, 8, "reconciliation must preserve the existing one-unit stock reservation");

    ambiguousProduct = await Product.create({
      name: "Ambiguous reserved-stock product", slug: `ambiguous-reconciliation-stock-${suffix}`,
      category: "Testing", price: 125, stock: 9, sizes: ["M"], active: true,
    });
    // Seed the same one-unit reservation for the ambiguous/empty-result path.
    const ambiguousReservation = await Product.updateOne(
      { _id: ambiguousProduct._id, active: true, stock: { $gte: 1 } },
      { $inc: { stock: -1 } }
    );
    assert.equal(ambiguousReservation.modifiedCount, 1);
    assert.equal((await Product.findById(ambiguousProduct._id)).stock, 8);
    const ambiguousOrder = await Order.create({
      customer: {
        name: body.customerName, phone: body.phone, address: body.shippingAddress,
        city: body.city, state: body.state, pincode: body.pincode,
      },
      items: [{
        productId: ambiguousProduct._id, name: ambiguousProduct.name,
        price: 125, size: "M", quantity: 1,
      }],
      subtotal: 125, shippingFee: 0, total: 125,
      paymentMethod: "Razorpay", paymentStatus: "PENDING", status: "Pending",
    });
    const ambiguousKey = idempotencyKey + "_ambiguous";
    const ambiguousAttempt = await PaymentAttempt.create({
      orderId: ambiguousOrder._id, amountPaise: 12500, currency: "INR",
      idempotencyKey: ambiguousKey, requestFingerprint,
      failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN",
      status: "CREATED", expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    const ambiguousReceipt = "kv-" + String(ambiguousAttempt._id).slice(-24);
    global.fetch = async (requestUrl) => {
      const requestedReceipt = new URL(requestUrl).searchParams.get("receipt");
      assert.equal(requestedReceipt, ambiguousReceipt);
      const providerOrder = {
        id: "order_ambiguous_" + suffix, amount: 12500, currency: "INR",
        receipt: ambiguousReceipt,
        notes: { paymentAttemptId: String(ambiguousAttempt._id), karvioOrderId: String(ambiguousOrder._id) },
      };
      return { ok: true, status: 200, json: async () => ({ items: [providerOrder, { ...providerOrder, id: "order_ambiguous_duplicate_" + suffix }] }) };
    };
    const ambiguousResult = await postJson(url, body, { "Idempotency-Key": ambiguousKey });
    assert.equal(ambiguousResult.status, 202);
    assert.equal(ambiguousResult.body.code, "CHECKOUT_RECONCILIATION_PENDING");
    const unresolvedAttempt = await PaymentAttempt.findById(ambiguousAttempt._id).lean();
    assert.equal(unresolvedAttempt.razorpayOrderId, null);
    assert.equal(unresolvedAttempt.failureCode, "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN");
    const unresolvedOrder = await Order.findById(ambiguousOrder._id).lean();
    assert.equal(unresolvedOrder.status, "Pending");
    assert.equal(unresolvedOrder.paymentStatus, "PENDING");
    assert.equal((await Product.findById(ambiguousProduct._id)).stock, 8, "ambiguous results must preserve the existing one-unit reservation");

    // An empty receipt search can be provider-visibility lag, not proof that
    // Razorpay failed to create the order. It must remain unresolved as well.
    global.fetch = async (requestUrl) => {
      assert.equal(new URL(requestUrl).searchParams.get("receipt"), ambiguousReceipt);
      return { ok: true, status: 200, json: async () => ({ items: [] }) };
    };
    const emptyResult = await postJson(url, body, { "Idempotency-Key": ambiguousKey });
    assert.equal(emptyResult.status, 202);
    assert.equal(emptyResult.body.code, "CHECKOUT_RECONCILIATION_PENDING");
    const stillUnresolvedAttempt = await PaymentAttempt.findById(ambiguousAttempt._id).lean();
    assert.equal(stillUnresolvedAttempt.razorpayOrderId, null);
    assert.equal(stillUnresolvedAttempt.failureCode, "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN");
    const stillPendingOrder = await Order.findById(ambiguousOrder._id).lean();
    assert.equal(stillPendingOrder.status, "Pending");
    assert.equal(stillPendingOrder.paymentStatus, "PENDING");
    assert.equal((await Product.findById(ambiguousProduct._id)).stock, 8, "empty results must preserve the existing one-unit reservation");
    await PaymentAttempt.deleteOne({ _id: ambiguousAttempt._id });
    await Order.deleteOne({ _id: ambiguousOrder._id });
    await Product.deleteOne({ _id: ambiguousProduct._id });
  } finally {
    global.fetch = previous.fetch;
    await new Promise((resolve) => server.close(resolve));
    if (attempt) await PaymentAttempt.deleteOne({ _id: attempt._id });
    if (order) await Order.deleteOne({ _id: order._id });
    if (product) await Product.deleteOne({ _id: product._id });
    if (ambiguousProduct) await Product.deleteOne({ _id: ambiguousProduct._id });
    await mongoose.disconnect();
    for (const [key, value] of [["RAZORPAY_KEY_ID", previous.keyId], ["RAZORPAY_KEY_SECRET", previous.keySecret], ["RAZORPAY_MODE", previous.mode]]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});


test("concurrent Razorpay reconciliation retries both return the single persisted provider order", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI replica-set MongoDB service");
  const crypto = require("node:crypto");
  const previous = {
    keyId: process.env.RAZORPAY_KEY_ID,
    keySecret: process.env.RAZORPAY_KEY_SECRET,
    mode: process.env.RAZORPAY_MODE,
    fetch: global.fetch,
  };
  const keyId = "rzp_test_karvioCI123";
  const keySecret = "karvio-ci-payment-secret";
  process.env.RAZORPAY_KEY_ID = keyId;
  process.env.RAZORPAY_KEY_SECRET = keySecret;
  process.env.RAZORPAY_MODE = "test";
  await mongoose.connect(uri);

  const suffix = `${process.pid}-concurrent-${Date.now()}`;
  const idempotencyKey = `reconcile-${suffix}`;
  const productId = new mongoose.Types.ObjectId();
  const body = {
    customerName: "KARVIO Concurrent Reconciliation Test",
    phone: "9876543210",
    shippingAddress: "Test Street",
    city: "Hyderabad",
    state: "Telangana",
    pincode: "500001",
    items: [{ productId: String(productId), quantity: 1, size: "M" }],
  };
  const normalized = {
    customerName: body.customerName.trim(),
    phone: body.phone.trim(),
    shippingAddress: body.shippingAddress.trim(),
    city: body.city.trim(),
    state: body.state.trim(),
    pincode: body.pincode.trim(),
    items: body.items.map((item) => ({
      productId: String(item.productId),
      quantity: item.quantity,
      size: item.size.trim(),
    })).sort((a, b) => a.productId.localeCompare(b.productId) || a.size.localeCompare(b.size)),
  };
  const requestFingerprint = crypto.createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
  let product;
  let order;
  let attempt;
  const app = express();
  app.use(express.json());
  app.use("/api/v1/payments/razorpay", razorpayRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const url = `http://127.0.0.1:${server.address().port}/api/v1/payments/razorpay/orders`;

  let lookupCalls = 0;
  let releaseLookups;
  let releaseLookupGate;
  const bothLookupsStarted = new Promise((resolve) => { releaseLookups = resolve; });
  const lookupGate = new Promise((resolve) => { releaseLookupGate = resolve; });
  global.fetch = async (requestUrl, options) => {
    lookupCalls += 1;
    assert.equal(options.method, "GET");
    const receipt = "kv-" + String(attempt._id).slice(-24);
    assert.equal(new URL(requestUrl).searchParams.get("receipt"), receipt);
    if (lookupCalls === 2) {
      releaseLookups();
      releaseLookupGate();
    }
    await lookupGate;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        items: [{
          id: "order_concurrent_recovered_" + suffix,
          amount: 12500,
          currency: "INR",
          receipt,
          notes: { paymentAttemptId: String(attempt._id), karvioOrderId: String(order._id) },
        }],
      }),
    };
  };

  try {
    product = await Product.create({
      _id: productId,
      name: "Concurrent reconciliation reserved-stock product",
      slug: `concurrent-reconciliation-stock-${suffix}`,
      category: "Testing",
      price: 125,
      stock: 9,
      sizes: ["M"],
      active: true,
    });
    const reservation = await Product.updateOne(
      { _id: product._id, active: true, stock: { $gte: 1 } },
      { $inc: { stock: -1 } }
    );
    assert.equal(reservation.modifiedCount, 1);
    order = await Order.create({
      customer: {
        name: body.customerName,
        phone: body.phone,
        address: body.shippingAddress,
        city: body.city,
        state: body.state,
        pincode: body.pincode,
      },
      items: [{ productId: product._id, name: product.name, price: 125, size: "M", quantity: 1 }],
      subtotal: 125,
      shippingFee: 0,
      total: 125,
      paymentMethod: "Razorpay",
      paymentStatus: "PENDING",
      status: "Pending",
    });
    attempt = await PaymentAttempt.create({
      orderId: order._id,
      amountPaise: 12500,
      currency: "INR",
      idempotencyKey,
      requestFingerprint,
      failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN",
      status: "CREATED",
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    const receipt = "kv-" + String(attempt._id).slice(-24);
    // Concurrent retries must both load the same persisted receipt before lookup.
    await PaymentAttempt.updateOne({ _id: attempt._id }, { $set: { razorpayReceipt: receipt } });

    let lookupWatchdog;
    let first;
    let second;
    try {
      // Start the watchdog before awaiting either request. If one retry never
      // reaches the provider lookup, Promise.all must not hang the test.
      [first, second] = await Promise.race([
        (async () => {
          const requests = Promise.all([
            postJson(url, body, { "Idempotency-Key": idempotencyKey }),
            postJson(url, body, { "Idempotency-Key": idempotencyKey }),
          ]);
          await bothLookupsStarted;
          return requests;
        })(),
        new Promise((_, reject) => {
          lookupWatchdog = setTimeout(() => {
            reject(new Error("Both concurrent retries must reach the Razorpay reconciliation lookup"));
          }, 5000);
        }),
      ]);
    } finally {
      clearTimeout(lookupWatchdog);
    }
    assert.equal(lookupCalls, 2);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(first.body.payment.orderId, "order_concurrent_recovered_" + suffix);
    assert.equal(second.body.payment.orderId, "order_concurrent_recovered_" + suffix);
    const persisted = await PaymentAttempt.findById(attempt._id).lean();
    assert.equal(persisted.razorpayOrderId, "order_concurrent_recovered_" + suffix);
    assert.equal(persisted.failureCode, undefined);
    assert.equal((await Product.findById(product._id)).stock, 8,
      "concurrent reconciliation must preserve the one-unit inventory reservation");
  } finally {
    // Always unblock any request waiting in the mocked provider lookup, including
    // when the second concurrent request never reaches fetch.
    if (releaseLookupGate) releaseLookupGate();
    global.fetch = previous.fetch;
    await new Promise((resolve) => server.close(resolve));
    if (attempt) await PaymentAttempt.deleteOne({ _id: attempt._id });
    if (order) await Order.deleteOne({ _id: order._id });
    if (product) await Product.deleteOne({ _id: product._id });
    await mongoose.disconnect();
    for (const [key, value] of [["RAZORPAY_KEY_ID", previous.keyId], ["RAZORPAY_KEY_SECRET", previous.keySecret], ["RAZORPAY_MODE", previous.mode]]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
