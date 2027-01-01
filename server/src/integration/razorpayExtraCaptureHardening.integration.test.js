"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const PaymentAttempt = require("../models/PaymentAttempt");
const routes = require("../routes/razorpayWebhook");

test("extra captures are validated, recorded once, and do not alter a paid order", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI is required and must use a MongoDB replica set");

  const previousSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const secret = "extra-capture-integration-secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = secret;

  let server;
  let order;
  let attempt;
  await mongoose.connect(uri);

  try {
    await Promise.all([Order.init(), PaymentAttempt.init()]);
    order = await Order.create({
      customer: {
        name: "Integration Test",
        phone: "9876543210",
        address: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [{
        productId: new mongoose.Types.ObjectId(),
        name: "Test product",
        price: 100,
        size: "M",
        quantity: 1,
      }],
      subtotal: 100,
      shippingFee: 0,
      total: 100,
      paymentMethod: "Razorpay",
      paymentStatus: "PENDING",
      status: "Pending",
    });
    const razorpayOrderId = `order_${order._id}`;
    attempt = await PaymentAttempt.create({
      orderId: order._id,
      razorpayOrderId,
      amountPaise: 10000,
      currency: "INR",
      idempotencyKey: `extra-capture-${order._id}`,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      status: "CREATED",
    });

    const app = express();
    app.use("/webhook", express.raw({ type: "*/*" }), routes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const endpoint = `http://127.0.0.1:${server.address().port}/webhook`;

    const send = async ({ paymentId, eventId, amount = 10000 }) => {
      const body = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: paymentId,
              order_id: razorpayOrderId,
              amount,
              currency: "INR",
            },
          },
        },
      });
      return fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-event-id": eventId,
          "x-razorpay-signature": crypto.createHmac("sha256", secret).update(body).digest("hex"),
        },
        body,
      });
    };

    const first = await send({ paymentId: "pay_primary", eventId: "event-primary" });
    assert.equal(first.status, 200);

    const extra = await send({ paymentId: "pay_extra", eventId: "event-extra" });
    assert.equal(extra.status, 200);

    const duplicate = await send({ paymentId: "pay_extra", eventId: "event-extra-retry" });
    assert.equal(duplicate.status, 200);

    const invalid = await send({
      paymentId: "pay_wrong_amount",
      eventId: "event-wrong-amount",
      amount: 999,
    });
    assert.equal(invalid.status, 409);

    const savedAttempt = await PaymentAttempt.findById(attempt._id).lean();
    assert.equal(savedAttempt.status, "CAPTURED");
    assert.equal(savedAttempt.razorpayPaymentId, "pay_primary");
    assert.deepEqual(
      savedAttempt.extraCaptures.map((capture) => capture.providerPaymentId),
      ["pay_extra"]
    );
    assert.ok(savedAttempt.webhookEventIds.includes("event-extra"));
    assert.ok(savedAttempt.webhookEventIds.includes("event-extra-retry"));
    assert.ok(!savedAttempt.webhookEventIds.includes("event-wrong-amount"));

    const savedOrder = await Order.findById(order._id).lean();
    assert.equal(savedOrder.status, "Confirmed");
    assert.equal(savedOrder.paymentStatus, "PAID");
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (attempt) await PaymentAttempt.deleteOne({ _id: attempt._id });
    if (order) await Order.deleteOne({ _id: order._id });
    await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret;
  }
});
