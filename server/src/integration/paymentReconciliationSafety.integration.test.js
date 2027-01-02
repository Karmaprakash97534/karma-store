"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const express = require("express");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const PaymentAttempt = require("../models/PaymentAttempt");
const webhookRoutes = require("../routes/razorpayWebhook");
const adminRoutes = require("../routes/adminRoutes");
const { signAdminToken } = require("../utils/adminAuth");

test("Razorpay duplicate and late captures are safely queued for admin review", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI is required");
  const previousWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const previousAdminSecret = process.env.ADMIN_JWT_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = "test-webhook-secret-at-least-32-bytes";
  process.env.ADMIN_JWT_SECRET = "test-admin-secret-at-least-32-bytes";
  await mongoose.connect(uri);
  await Promise.all([Order.init(), PaymentAttempt.init()]);

  const orderIds = [];
  const attemptIds = [];
  const app = express();
  app.use("/webhook", express.raw({ type: "*/*" }), webhookRoutes);
  app.use("/admin", express.json(), adminRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));

  async function createPair(label) {
    const order = await Order.create({
      customer: { name: "Test", phone: "9876543210", address: "Test", city: "Hyderabad", state: "Telangana", pincode: "500001" },
      items: [{ productId: new mongoose.Types.ObjectId(), name: "Test item", price: 100, size: "M", quantity: 1 }],
      subtotal: 100, shippingFee: 0, total: 100, paymentMethod: "Razorpay",
      paymentStatus: "PENDING", status: "Pending",
    });
    orderIds.push(order._id);
    const attempt = await PaymentAttempt.create({
      orderId: order._id, razorpayReceipt: `kv-${order._id}`, razorpayOrderId: `order_${order._id}`,
      amountPaise: 10000, currency: "INR", idempotencyKey: `${label}-${order._id}`,
      expiresAt: new Date(Date.now() + 600000), status: "CREATED",
    });
    attemptIds.push(attempt._id);
    return { order, attempt };
  }

  async function send(event, orderId, paymentId, eventId, amount = 10000) {
    const body = JSON.stringify({
      event,
      payload: { payment: { entity: { id: paymentId, order_id: `order_${orderId}`, amount, currency: "INR" } } },
    });
    return fetch(`http://127.0.0.1:${server.address().port}/webhook/`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-event-id": eventId,
        "x-razorpay-signature": crypto.createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET).update(body).digest("hex"),
      },
      body,
    });
  }

  try {
    const first = await createPair("extra-capture");
    assert.equal((await send("payment.captured", first.order._id, "pay_first", "event-first")).status, 200);
    assert.equal((await send("payment.captured", first.order._id, "pay_second", "event-second")).status, 200);
    assert.equal((await send("payment.captured", first.order._id, "pay_second", "event-second-retry")).status, 200);
    assert.equal((await send("payment.captured", first.order._id, "pay_bad_amount", "event-bad", 9999)).status, 409);

    const savedFirst = await PaymentAttempt.findById(first.attempt._id).lean();
    assert.equal(savedFirst.status, "CAPTURED");
    assert.equal(savedFirst.razorpayPaymentId, "pay_first");
    assert.deepEqual(savedFirst.extraCaptures.map((item) => item.providerPaymentId), ["pay_second"]);
    assert.equal(savedFirst.webhookEventIds.includes("event-second"), true);
    assert.equal(savedFirst.webhookEventIds.includes("event-second-retry"), true);
    const firstOrderAfterExtraCapture = await Order.findById(first.order._id).lean();
    assert.equal(firstOrderAfterExtraCapture.status, "Confirmed");
    assert.equal(firstOrderAfterExtraCapture.paymentStatus, "PAID");

    const late = await createPair("late-capture");
    assert.equal((await send("payment.failed", late.order._id, "pay_failed", "event-failed")).status, 200);
    assert.equal((await send("payment.captured", late.order._id, "pay_late", "event-late")).status, 200);
    const savedLate = await PaymentAttempt.findById(late.attempt._id).lean();
    const savedOrder = await Order.findById(late.order._id).lean();
    assert.equal(savedLate.status, "REFUND_PENDING");
    assert.equal(savedLate.reconciliation.status, "REQUIRED");
    assert.equal(savedLate.reconciliation.providerPaymentId, "pay_late");
    assert.equal(savedOrder.status, "Cancelled");
    assert.equal(savedOrder.paymentStatus, "REFUND_PENDING");

    const unauthorized = await fetch(`http://127.0.0.1:${server.address().port}/admin/payments/reconciliation`);
    assert.equal(unauthorized.status, 401);
    const authorized = await fetch(`http://127.0.0.1:${server.address().port}/admin/payments/reconciliation`, {
      headers: { authorization: `Bearer ${signAdminToken()}` },
    });
    assert.equal(authorized.status, 200);
    const queue = await authorized.json();
    assert.ok(queue.items.some((item) => String(item._id) === String(first.attempt._id)));
    assert.ok(queue.items.some((item) => String(item._id) === String(late.attempt._id)));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await PaymentAttempt.deleteMany({ _id: { $in: attemptIds } });
    await Order.deleteMany({ _id: { $in: orderIds } });
    await mongoose.disconnect();
    if (previousWebhookSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previousWebhookSecret;
    if (previousAdminSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = previousAdminSecret;
  }
});
