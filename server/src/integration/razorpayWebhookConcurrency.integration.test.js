"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const Product = require("../models/Product");
const PaymentAttempt = require("../models/PaymentAttempt");
const webhookRoutes = require("../routes/razorpayWebhook");
const verificationRoutes = require("../routes/razorpayPaymentVerificationRoutes");
const { createWebhookSignature, createCheckoutSignature } = require("../utils/razorpaySecurity");

test("parallel duplicate webhooks apply each payment transition once", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to a replica-set MongoDB");
  const previousSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const previousKeySecret = process.env.RAZORPAY_KEY_SECRET;
  const webhookSecret = "karvio-ci-webhook-secret";
  const keySecret = "karvio-ci-key-secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
  process.env.RAZORPAY_KEY_SECRET = keySecret;

  const created = [];
  let server;
  let connected = false;

  try {
    await mongoose.connect(uri);
    connected = true;
    await Promise.all([Order.init(), Product.init(), PaymentAttempt.init()]);

    const app = express();
    app.use("/webhook", express.raw({ type: "application/json" }), webhookRoutes);
    app.use("/checkout", express.json(), verificationRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const url = `http://127.0.0.1:${server.address().port}/webhook`;

    async function seed(label) {
      const suffix = `${label}-${process.pid}-${Date.now()}`;
      // Stock 3 means 2 units are already reserved out of 5.
      const product = await Product.create({
        name: `Concurrency ${label}`,
        slug: `concurrency-${suffix}`,
        category: "Testing",
        price: 125,
        stock: 3,
        sizes: ["M"],
        active: true,
      });
      const order = await Order.create({
        customer: {
          name: "KARVIO Concurrency",
          phone: "9876543210",
          address: "Test Street",
          city: "Hyderabad",
          state: "Telangana",
          pincode: "500001",
        },
        items: [{ productId: product._id, name: product.name, price: 125, size: "M", quantity: 2 }],
        subtotal: 250,
        shippingFee: 0,
        total: 250,
        paymentMethod: "Razorpay",
        stockState: "reserved",
      });
      const attempt = await PaymentAttempt.create({
        orderId: order._id,
        amountPaise: 25000,
        idempotencyKey: `conc-${suffix}`,
        // Razorpay IDs are alphanumeric; labels intentionally contain hyphens.
        razorpayOrderId: `order_${new mongoose.Types.ObjectId()}`,
        expiresAt: new Date(Date.now() + 600_000),
      });
      created.push({ product, order, attempt });
      return { product, order, attempt };
    }

    async function sendParallel(eventName, attempt, count = 8) {
      const rawBody = Buffer.from(JSON.stringify({
        event: eventName,
        payload: {
          payment: {
            entity: {
              id: `pay_${attempt._id}`,
              order_id: attempt.razorpayOrderId,
              amount: attempt.amountPaise,
              currency: "INR",
            },
          },
        },
      }));
      const headers = {
        "content-type": "application/json",
        "x-razorpay-event-id": `evt-${attempt._id}`,
        "x-razorpay-signature": createWebhookSignature({ rawBody, webhookSecret }),
      };
      return Promise.all(Array.from({ length: count }, async () => {
        const response = await fetch(url, { method: "POST", headers, body: rawBody });
        await response.arrayBuffer();
        return response.status;
      }));
    }

    async function verify(attempt) {
      const paymentId = `pay_${attempt._id}`;
      const response = await fetch(url.replace("/webhook", "/checkout/verify"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          attemptId: String(attempt._id),
          razorpay_order_id: attempt.razorpayOrderId,
          razorpay_payment_id: paymentId,
          razorpay_signature: createCheckoutSignature({
            orderId: attempt.razorpayOrderId, paymentId, keySecret,
          }),
        }),
      });
      await response.arrayBuffer();
      return response.status;
    }

    async function assertPaidOnce({ product, order, attempt }) {
      const savedAttempt = await PaymentAttempt.findById(attempt._id).lean();
      const savedOrder = await Order.findById(order._id).lean();
      assert.equal(savedAttempt.status, "CAPTURED");
      assert.equal(savedAttempt.webhookEventIds.length, 1);
      assert.equal(savedOrder.paymentStatus, "PAID");
      assert.equal(savedOrder.status, "Confirmed");
      assert.equal((await Product.findById(product._id).lean()).stock, 3);
    }

    async function check(event, expected) {
      const { product, order, attempt } = await seed(expected.attemptStatus);
      assert.deepEqual(await sendParallel(event, attempt), Array(8).fill(200));
      const savedAttempt = await PaymentAttempt.findById(attempt._id).lean();
      const savedOrder = await Order.findById(order._id).lean();
      assert.equal(savedAttempt.status, expected.attemptStatus);
      assert.equal(savedAttempt.webhookEventIds.length, 1);
      assert.equal(savedOrder.paymentStatus, expected.paymentStatus);
      assert.equal(savedOrder.status, expected.orderStatus);
      assert.equal((await Product.findById(product._id).lean()).stock, expected.stock);
    }

    // Webhook arrives before the browser calls verify.
    const first = await seed("webhook-first");
    assert.deepEqual(await sendParallel("payment.captured", first.attempt, 1), [200]);
    assert.equal(await verify(first.attempt), 200, "verify after capture must succeed");
    await assertPaidOnce(first);

    // Browser verification and the capture webhook race each other.
    for (let i = 0; i < 20; i += 1) {
      const race = await seed(`race-${i}`);
      const [verifyStatus, webhookStatuses] = await Promise.all([
        verify(race.attempt),
        sendParallel("payment.captured", race.attempt, 1),
      ]);
      assert.equal(verifyStatus, 200, `verify failed in race ${i}`);
      assert.deepEqual(webhookStatuses, [200]);
      await assertPaidOnce(race);
    }

    // A late provider capture after cancellation must be reconciled, never fulfilled.
    const late = await seed("late-capture-after-cancel");
    await Product.updateOne({ _id: late.product._id }, { $set: { stock: 5 } });
    await Order.updateOne(
      { _id: late.order._id },
      { $set: { status: "Cancelled", paymentStatus: "FAILED", stockState: "released" } }
    );
    await PaymentAttempt.updateOne(
      { _id: late.attempt._id },
      { $set: { status: "CANCELLED", failureCode: "ORDER_CANCELLED" } }
    );
    assert.deepEqual(await sendParallel("payment.captured", late.attempt), Array(8).fill(200));
    const lateAttempt = await PaymentAttempt.findById(late.attempt._id).lean();
    const lateOrder = await Order.findById(late.order._id).lean();
    assert.equal(lateAttempt.status, "REFUND_PENDING");
    assert.equal(lateAttempt.reconciliation.status, "REQUIRED");
    assert.equal(lateAttempt.reconciliation.reason, "CAPTURE_AFTER_TERMINAL_ATTEMPT");
    assert.equal(lateAttempt.reconciliation.providerPaymentId, `pay_${late.attempt._id}`);
    assert.equal(lateAttempt.webhookEventIds.length, 1);
    assert.equal(lateOrder.status, "Cancelled", "late capture must not confirm a cancelled order");
    assert.equal(lateOrder.paymentStatus, "REFUND_PENDING");
    assert.equal(lateOrder.stockState, "released");
    assert.equal((await Product.findById(late.product._id).lean()).stock, 5,
      "late capture must not deduct already-restored stock");

    await check("payment.captured", {
      attemptStatus: "CAPTURED",
      paymentStatus: "PAID",
      orderStatus: "Confirmed",
      stock: 3,
    });
    await check("payment.failed", {
      attemptStatus: "FAILED",
      paymentStatus: "FAILED",
      orderStatus: "Cancelled",
      stock: 5,
    });
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    for (const { product, order, attempt } of created) {
      await Product.deleteOne({ _id: product._id });
      await Order.deleteOne({ _id: order._id });
      await PaymentAttempt.deleteOne({ _id: attempt._id });
    }
    if (connected) await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret;
    if (previousKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previousKeySecret;
  }
});
