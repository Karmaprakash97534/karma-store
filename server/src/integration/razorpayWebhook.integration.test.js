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

  const paymentEntity = {
    id: `pay_test_${suffix}`,
    order_id: attempt.razorpayOrderId,
    amount: attempt.amountPaise,
    currency: "INR",
  };

  try {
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
    const failedProduct = await Product.create({
      name: "Webhook failure restock product",
      slug: `webhook-failure-restock-${suffix}`,
      category: "Testing",
      price: 125,
      stock: 3,
      sizes: ["M"],
    });
    const failedOrder = await Order.create({
      customer: { name: "KARVIO Failed Payment", phone: "9876543210", address: "Test Street", city: "Hyderabad", state: "Telangana", pincode: "500001" },
      items: [{ productId: failedProduct._id, name: failedProduct.name, price: 125, size: "M", quantity: 2 }],
      subtotal: 250, shippingFee: 0, total: 250, paymentMethod: "Razorpay",
    });
    const failedAttempt = await PaymentAttempt.create({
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
    const cancelledOrder = await Order.create({
      customer: { name: "KARVIO Cancelled Capture", phone: "9876543210", address: "Test Street", city: "Hyderabad", state: "Telangana", pincode: "500001" },
      items: [{ productId: new mongoose.Types.ObjectId(), name: "Cancelled order item", price: 125, size: "M", quantity: 1 }],
      subtotal: 125, shippingFee: 0, total: 125, paymentMethod: "Razorpay", status: "Cancelled",
    });
    const cancelledAttempt = await PaymentAttempt.create({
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
    // A later capture notification for a payment already captured before admin
    // cancellation must not downgrade or overwrite the existing refund review.
    const alreadyRefundPendingOrder = await Order.create({
      customer: { name: "KARVIO Existing Refund Review", phone: "9876543210", address: "Test Street", city: "Hyderabad", state: "Telangana", pincode: "500001" },
      items: [{ productId: new mongoose.Types.ObjectId(), name: "Refund review item", price: 125, size: "M", quantity: 1 }],
      subtotal: 125, shippingFee: 0, total: 125, paymentMethod: "Razorpay",
      status: "Cancelled", paymentStatus: "REFUND_PENDING",
    });
    const alreadyRefundPendingAttempt = await PaymentAttempt.create({
      orderId: alreadyRefundPendingOrder._id, status: "REFUND_PENDING",
      amountPaise: 12500, idempotencyKey: \`existing-refund-review-\${suffix}\`,
      razorpayOrderId: \`order_existing_refund_\${suffix}\`,
      razorpayPaymentId: \`pay_original_capture_\${suffix}\`,
      reconciliation: {
        status: "REQUIRED", reason: "ADMIN_CANCELLED_AFTER_CAPTURE",
        providerPaymentId: \`pay_original_capture_\${suffix}\`, detectedAt: new Date(),
      },
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    const repeatedCapture = await sendEvent("payment.captured", "evt-existing-refund-review", {
      id: \`pay_original_capture_\${suffix}\`,
      order_id: alreadyRefundPendingAttempt.razorpayOrderId,
      amount: alreadyRefundPendingAttempt.amountPaise, currency: "INR",
    });
    assert.equal(repeatedCapture.status, 200);
    const unchangedRefundAttempt = await PaymentAttempt.findById(alreadyRefundPendingAttempt._id).lean();
    assert.equal(unchangedRefundAttempt.status, "REFUND_PENDING");
    assert.equal(unchangedRefundAttempt.reconciliation.reason, "ADMIN_CANCELLED_AFTER_CAPTURE");
    assert.equal(unchangedRefundAttempt.reconciliation.providerPaymentId, \`pay_original_capture_\${suffix}\`);
    const unchangedRefundOrder = await Order.findById(alreadyRefundPendingOrder._id).lean();
    assert.equal(unchangedRefundOrder.status, "Cancelled");
    assert.equal(unchangedRefundOrder.paymentStatus, "REFUND_PENDING");

    await PaymentAttempt.deleteMany({ _id: { $in: [failedAttempt._id, cancelledAttempt._id, alreadyRefundPendingAttempt._id] } });
    await Order.deleteMany({ _id: { $in: [failedOrder._id, cancelledOrder._id, alreadyRefundPendingOrder._id] } });
    await Product.deleteOne({ _id: failedProduct._id });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await PaymentAttempt.deleteOne({ _id: attempt._id });
    if (lateAttempt) await PaymentAttempt.deleteOne({ _id: lateAttempt._id });
    await Order.deleteMany({ _id: { $in: [order._id, ...(lateOrder ? [lateOrder._id] : [])] } });
    await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret;
  }
});
