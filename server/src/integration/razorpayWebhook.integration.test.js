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

test("Razorpay webhook verifies raw bytes and applies payment updates idempotently", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI replica-set MongoDB service");
  const previousSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const webhookSecret = "karvio-ci-webhook-secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
  await mongoose.connect(uri);

  const suffix = `${process.pid}-${Date.now()}`;
  const order = await Order.create({
    customer: {
      name: "KARVIO Payment Test",
      phone: "9876543210",
      address: "Test Street",
      city: "Hyderabad",
      state: "Telangana",
      pincode: "500001",
    },
    items: [{
      productId: new mongoose.Types.ObjectId(),
      name: "Payment test product",
      price: 125,
      size: "M",
      quantity: 1,
    }],
    subtotal: 125,
    shippingFee: 0,
    total: 125,
    paymentMethod: "Razorpay",
  });
  const attempt = await PaymentAttempt.create({
    orderId: order._id,
    amountPaise: 12500,
    idempotencyKey: `webhook-test-${suffix}`,
    razorpayOrderId: `order_test_${suffix}`,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });

  const app = express();
  app.use(
    "/api/v1/payments/razorpay/webhook",
    express.raw({ type: "application/json" }),
    webhookRoutes
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const url = `http://127.0.0.1:${server.address().port}/api/v1/payments/razorpay/webhook`;

  async function sendEvent(eventName, eventId, entity, validSignature = true) {
    const rawBody = Buffer.from(JSON.stringify({
      event: eventName,
      payload: { payment: { entity } },
    }));
    const signature = createWebhookSignature({ rawBody, webhookSecret });
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-event-id": eventId,
        "x-razorpay-signature": validSignature ? signature : "0".repeat(64),
      },
      body: rawBody,
    });
    return { status: response.status, body: await response.json() };
  }

  let lateOrder;
  let lateAttempt;
  let failedProduct;
  let failedOrder;
  let failedAttempt;
  let cancelledOrder;
  let cancelledAttempt;

  const paymentEntity = {
    id: `pay_test_${suffix}`,
    order_id: attempt.razorpayOrderId,
    amount: attempt.amountPaise,
    currency: "INR",
  };

  try {
    const malformedBody = Buffer.from("{\\"event\\":");
    const malformedSignature = createWebhookSignature({ rawBody: malformedBody, webhookSecret });
    const malformedResponse = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-event-id": "evt-malformed",
        "x-razorpay-signature": malformedSignature,
      },
      body: malformedBody,
    });
    assert.equal(malformedResponse.status, 400, "signed malformed JSON must be rejected");

    const missingSignatureResponse = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-event-id": "evt-missing-signature",
      },
      body: malformedBody,
    });
    assert.equal(missingSignatureResponse.status, 400, "missing signature must be rejected");


    const unknownPayload = Buffer.from(JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: {
        id: "pay_unknown_attempt",
        order_id: "order_unknown_attempt",
        amount: 12500,
        currency: "INR",
      } } },
    }));
    const unknownSignature = createWebhookSignature({ rawBody: unknownPayload, webhookSecret });
    const unknownResponse = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-event-id": "evt-unknown-attempt",
        "x-razorpay-signature": unknownSignature,
      },
      body: unknownPayload,
    });
    assert.equal(unknownResponse.status, 404, "unknown provider order must not be acknowledged as processed");

    const invalid = await sendEvent("payment.captured", "evt-invalid", paymentEntity, false);
    assert.equal(invalid.status, 400);
    assert.equal((await PaymentAttempt.findById(attempt._id)).status, "CREATED");

    const amountMismatch = await sendEvent("payment.captured", "evt-mismatch", {
      ...paymentEntity,
      amount: 1,
    });
    assert.equal(amountMismatch.status, 409);
    assert.equal((await PaymentAttempt.findById(attempt._id)).status, "CREATED");

    const captured = await sendEvent("payment.captured", "evt-captured", paymentEntity);
    assert.equal(captured.status, 200);
    const savedAttempt = await PaymentAttempt.findById(attempt._id).lean();
    assert.equal(savedAttempt.status, "CAPTURED");
    assert.deepEqual(savedAttempt.webhookEventIds, ["evt-captured"]);
    assert.equal(savedAttempt.razorpayPaymentId, paymentEntity.id);

    const savedOrder = await Order.findById(order._id).lean();
    assert.equal(savedOrder.paymentStatus, "PAID");
    assert.equal(savedOrder.status, "Confirmed");

    const duplicate = await sendEvent("payment.captured", "evt-captured", paymentEntity);
    assert.equal(duplicate.status, 200);
    assert.equal((await PaymentAttempt.findById(attempt._id)).webhookEventIds.length, 1);

    const lateFailure = await sendEvent("payment.failed", "evt-late-failure", {
      ...paymentEntity,
      error_code: "PAYMENT_DECLINED",
    });
    assert.equal(lateFailure.status, 200);
    assert.equal((await PaymentAttempt.findById(attempt._id)).status, "CAPTURED");
    assert.equal((await Order.findById(order._id)).paymentStatus, "PAID");
    lateOrder = await Order.create({
      customer: {
        name: "KARVIO Late Capture Test",
        phone: "9876543210",
        address: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [{
        productId: new mongoose.Types.ObjectId(),
        name: "Late capture product",
        price: 125,
        size: "M",
        quantity: 1,
      }],
      subtotal: 125,
      shippingFee: 0,
      total: 125,
      paymentMethod: "Razorpay",
    });
    lateAttempt = await PaymentAttempt.create({
      orderId: lateOrder._id,
      status: "EXPIRED",
      amountPaise: 12500,
      idempotencyKey: `late-capture-test-${suffix}`,
      razorpayOrderId: `order_late_${suffix}`,
      expiresAt: new Date(Date.now() - 60 * 1000),
    });
    const lateCapture = await sendEvent("payment.captured", "evt-late-capture", {
      id: `pay_late_${suffix}`,
      order_id: lateAttempt.razorpayOrderId,
      amount: lateAttempt.amountPaise,
      currency: "INR",
    });
    assert.equal(lateCapture.status, 200);
    const reconciledAttempt = await PaymentAttempt.findById(lateAttempt._id).lean();
    assert.equal(reconciledAttempt.status, "REFUND_PENDING");
    assert.equal(reconciledAttempt.reconciliation.status, "REQUIRED");
    assert.equal(reconciledAttempt.reconciliation.reason, "CAPTURE_AFTER_TERMINAL_ATTEMPT");
    assert.equal(reconciledAttempt.reconciliation.providerPaymentId, `pay_late_${suffix}`);
    const unreleasedOrder = await Order.findById(lateOrder._id).lean();
    assert.equal(unreleasedOrder.paymentStatus, "REFUND_PENDING");
    assert.equal(unreleasedOrder.status, "Pending");

    const duplicateLateCapture = await sendEvent("payment.captured", "evt-late-capture", {
      id: `pay_late_${suffix}`,
      order_id: lateAttempt.razorpayOrderId,
      amount: lateAttempt.amountPaise,
      currency: "INR",
    });
    assert.equal(duplicateLateCapture.status, 200);
    assert.equal((await PaymentAttempt.findById(lateAttempt._id)).webhookEventIds.length, 1);

    // A failed payment releases previously reserved stock exactly once.
    failedProduct = await Product.create({
      name: "Webhook failure restock product",
      slug: `webhook-failure-restock-${suffix}`,
      category: "Testing",
      price: 125,
      stock: 3,
      sizes: ["M"],
    });
    failedOrder = await Order.create({
      customer: { name: "KARVIO Failed Payment", phone: "9876543210", address: "Test Street", city: "Hyderabad", state: "Telangana", pincode: "500001" },
      items: [{ productId: failedProduct._id, name: failedProduct.name, price: 125, size: "M", quantity: 2 }],
      subtotal: 250, shippingFee: 0, total: 250, paymentMethod: "Razorpay",
    });
    failedAttempt = await PaymentAttempt.create({
      orderId: failedOrder._id, amountPaise: 25000,
      idempotencyKey: `failed-payment-test-${suffix}`,
      razorpayOrderId: `order_failed_${suffix}`,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    const failedEntity = {
      id: `pay_failed_${suffix}`, order_id: failedAttempt.razorpayOrderId,
      amount: failedAttempt.amountPaise, currency: "INR",
      error_code: "PAYMENT_DECLINED",
    };
    const failedEvent = await sendEvent("payment.failed", "evt-failed-payment", failedEntity);
    assert.equal(failedEvent.status, 200);
    assert.equal((await Product.findById(failedProduct._id)).stock, 5);
    assert.equal((await Order.findById(failedOrder._id)).status, "Cancelled");
    const duplicateFailedEvent = await sendEvent("payment.failed", "evt-failed-payment", failedEntity);
    assert.equal(duplicateFailedEvent.status, 200);
    assert.equal((await Product.findById(failedProduct._id)).stock, 5);

    // A capture after a cancelled order must enter reconciliation, not fulfilment.
    cancelledOrder = await Order.create({
      customer: { name: "KARVIO Cancelled Capture", phone: "9876543210", address: "Test Street", city: "Hyderabad", state: "Telangana", pincode: "500001" },
      items: [{ productId: new mongoose.Types.ObjectId(), name: "Cancelled order item", price: 125, size: "M", quantity: 1 }],
      subtotal: 125, shippingFee: 0, total: 125, paymentMethod: "Razorpay", status: "Cancelled",
    });
    cancelledAttempt = await PaymentAttempt.create({
      orderId: cancelledOrder._id, amountPaise: 12500,
      idempotencyKey: `cancelled-capture-test-${suffix}`,
      razorpayOrderId: `order_cancelled_${suffix}`,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    const cancelledCapture = await sendEvent("payment.captured", "evt-cancelled-capture", {
      id: `pay_cancelled_${suffix}`, order_id: cancelledAttempt.razorpayOrderId,
      amount: cancelledAttempt.amountPaise, currency: "INR",
    });
    assert.equal(cancelledCapture.status, 200);
    assert.equal((await PaymentAttempt.findById(cancelledAttempt._id)).status, "REFUND_PENDING");
    const stillCancelled = await Order.findById(cancelledOrder._id).lean();
    assert.equal(stillCancelled.status, "Cancelled");
    assert.equal(stillCancelled.paymentStatus, "REFUND_PENDING");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await PaymentAttempt.deleteOne({ _id: attempt._id });
    await PaymentAttempt.deleteMany({ _id: { $in: [attempt._id, ...[lateAttempt, failedAttempt, cancelledAttempt].filter(Boolean).map((item) => item._id)] } });
    await Order.deleteMany({ _id: { $in: [order._id, ...[lateOrder, failedOrder, cancelledOrder].filter(Boolean).map((item) => item._id)] } });
    if (failedProduct) await Product.deleteOne({ _id: failedProduct._id });
    await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret;
  }
});
