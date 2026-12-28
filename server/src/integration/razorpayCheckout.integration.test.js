"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const PaymentAttempt = require("../models/PaymentAttempt");
const razorpayRoutes = require("../routes/razorpayRoutes");
const { createCheckoutSignature } = require("../utils/razorpaySecurity");

function postJson(url, body) {
  return new Promise((resolve, reject) => {
    const request = http.request(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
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
