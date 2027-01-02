"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const Product = require("../models/Product");
const PaymentAttempt = require("../models/PaymentAttempt");
const webhookRoutes = require("../routes/razorpayWebhook");
const { createWebhookSignature } = require("../utils/razorpaySecurity");

test("parallel duplicate webhooks apply each payment transition once", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to a replica-set MongoDB");
  const previousSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const webhookSecret = "karvio-ci-webhook-secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;

  const created = [];
  let server;
  let connected = false;

  try {
    await mongoose.connect(uri);
    connected = true;
    await Promise.all([Order.init(), Product.init(), PaymentAttempt.init()]);

    const app = express();
    app.use("/webhook", express.raw({ type: "application/json" }), webhookRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const url = \`http://127.0.0.1:\${server.address().port}/webhook\`;

    async function seed(label) {
      const suffix = \`\${label}-\${process.pid}-\${Date.now()}\`;
      // Stock 3 means 2 units are already reserved out of 5.
      const product = await Product.create({
        name: \`Concurrency \${label}\`,
        slug: \`concurrency-\${suffix}\`,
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
        idempotencyKey: \`conc-\${suffix}\`,
        razorpayOrderId: \`order_\${suffix}\`,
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
              id: \`pay_\${attempt._id}\`,
              order_id: attempt.razorpayOrderId,
              amount: attempt.amountPaise,
              currency: "INR",
            },
          },
        },
      }));
      const headers = {
        "content-type": "application/json",
        "x-razorpay-event-id": \`evt-\${attempt._id}\`,
        "x-razorpay-signature": createWebhookSignature({ rawBody, webhookSecret }),
      };
      return Promise.all(Array.from({ length: count }, async () => {
        const response = await fetch(url, { method: "POST", headers, body: rawBody });
        await response.arrayBuffer();
        return response.status;
      }));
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
  }
});
