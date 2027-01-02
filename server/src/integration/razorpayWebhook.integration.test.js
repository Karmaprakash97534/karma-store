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

  async function sendRefundEvent(eventName, eventId, entity) {
    const rawBody = Buffer.from(JSON.stringify({
      event: eventName,
      payload: { refund: { entity } },
    }));
    const signature = createWebhookSignature({ rawBody, webhookSecret });
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-event-id": eventId,
        "x-razorpay-signature": signature,
      },
      body: rawBody,
    });
    return { status: response.status, body: await response.json() };
  }

  let lateOrder;
  let lateAttempt;
  let refundLifecycleOrder;
  let refundLifecycleAttempt;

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
      status: "CREATED",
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

    // Refund created is pending, partial processed refunds are cumulative,
    // and only a fully processed total resolves the late-capture reconciliation.
    const refundOne = {
      id: `rfnd_one_${suffix}`, payment_id: `pay_late_${suffix}`,
      amount: 5000, currency: "INR", status: "pending",
    };
    assert.equal((await sendRefundEvent("refund.created", "evt-refund-created", refundOne)).status, 200);
    let refundState = await PaymentAttempt.findById(lateAttempt._id).lean();
    assert.equal(refundState.status, "REFUND_PENDING");
    assert.equal(refundState.refundedAmountPaise, 0);
    assert.equal(refundState.refunds[0].status, "PENDING");

    assert.equal((await sendRefundEvent("refund.processed", "evt-refund-one-processed", {
      ...refundOne, status: "processed",
    })).status, 200);
    refundState = await PaymentAttempt.findById(lateAttempt._id).lean();
    assert.equal(refundState.refundedAmountPaise, 5000);
    assert.equal(refundState.status, "REFUND_PENDING");
    assert.equal((await Order.findById(lateOrder._id)).paymentStatus, "REFUND_PENDING");

    const refundTwo = {
      id: `rfnd_two_${suffix}`, payment_id: `pay_late_${suffix}`,
      amount: 7500, currency: "INR", status: "processed",
    };
    assert.equal((await sendRefundEvent("refund.processed", "evt-refund-two-processed", refundTwo)).status, 200);
    refundState = await PaymentAttempt.findById(lateAttempt._id).lean();
    assert.equal(refundState.status, "REFUNDED");
    assert.equal(refundState.refundedAmountPaise, 12500);
    assert.equal(refundState.reconciliation.status, "RESOLVED");
    assert.equal(refundState.reconciliation.resolution, "REFUNDED");
    assert.equal((await Order.findById(lateOrder._id)).paymentStatus, "REFUNDED");

    const excessiveRefund = await sendRefundEvent("refund.processed", "evt-refund-overflow", {
      id: `rfnd_overflow_${suffix}`, payment_id: `pay_late_${suffix}`,
      amount: 1, currency: "INR", status: "processed",
    });
    assert.equal(excessiveRefund.status, 409);
    refundState = await PaymentAttempt.findById(lateAttempt._id).lean();
    assert.equal(refundState.refundedAmountPaise, 12500);
    assert.equal(refundState.refunds.length, 2);

    // A delayed refund.created event cannot regress a processed refund.
    assert.equal((await sendRefundEvent("refund.created", "evt-refund-created-late", {
      ...refundTwo, status: "pending",
    })).status, 200);
    refundState = await PaymentAttempt.findById(lateAttempt._id).lean();
    assert.equal(refundState.status, "REFUNDED");
    assert.equal(refundState.refundedAmountPaise, 12500);

    // A failed refund can later be confirmed as processed. Partial refunds must
    // not mark an otherwise-paid order as fully refunded.
    refundLifecycleOrder = await Order.create({
      customer: {
        name: "KARVIO Refund Lifecycle",
        phone: "9876543210",
        address: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [{
        productId: new mongoose.Types.ObjectId(),
        name: "Refund lifecycle product",
        price: 125,
        size: "M",
        quantity: 1,
      }],
      subtotal: 125,
      shippingFee: 0,
      total: 125,
      paymentMethod: "Razorpay",
      paymentStatus: "PAID",
      status: "Confirmed",
    });
    refundLifecycleAttempt = await PaymentAttempt.create({
      orderId: refundLifecycleOrder._id,
      status: "CAPTURED",
      amountPaise: 12500,
      idempotencyKey: `refund-lifecycle-${suffix}`,
      razorpayOrderId: `order_refund_lifecycle_${suffix}`,
      razorpayPaymentId: `pay_refund_lifecycle_${suffix}`,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    const lifecycleRefund = {
      id: `rfnd_lifecycle_${suffix}`,
      payment_id: refundLifecycleAttempt.razorpayPaymentId,
      amount: 5000,
      currency: "INR",
    };
    assert.equal((await sendRefundEvent("refund.created", "evt-lifecycle-created", {
      ...lifecycleRefund, status: "pending",
    })).status, 200);
    assert.equal((await sendRefundEvent("refund.failed", "evt-lifecycle-failed", {
      ...lifecycleRefund, status: "failed",
    })).status, 200);
    let lifecycleState = await PaymentAttempt.findById(refundLifecycleAttempt._id).lean();
    assert.equal(lifecycleState.refunds[0].status, "FAILED");
    assert.equal(lifecycleState.refundedAmountPaise, 0);

    const mismatchedRefund = await sendRefundEvent("refund.processed", "evt-lifecycle-mismatch", {
      ...lifecycleRefund, amount: 5001, status: "processed",
    });
    assert.equal(mismatchedRefund.status, 409);
    lifecycleState = await PaymentAttempt.findById(refundLifecycleAttempt._id).lean();
    assert.equal(lifecycleState.refunds[0].amountPaise, 5000);
    assert.equal(lifecycleState.refunds[0].status, "FAILED");

    assert.equal((await sendRefundEvent("refund.processed", "evt-lifecycle-processed", {
      ...lifecycleRefund, status: "processed",
    })).status, 200);
    lifecycleState = await PaymentAttempt.findById(refundLifecycleAttempt._id).lean();
    assert.equal(lifecycleState.refunds[0].status, "PROCESSED");
    assert.equal(lifecycleState.refundedAmountPaise, 5000);
    assert.equal(lifecycleState.status, "CAPTURED");
    assert.equal((await Order.findById(refundLifecycleOrder._id)).paymentStatus, "PAID");

    const duplicateProcessedRefund = await sendRefundEvent("refund.processed", "evt-lifecycle-processed", {
      ...lifecycleRefund, status: "processed",
    });
    assert.equal(duplicateProcessedRefund.status, 200);
    lifecycleState = await PaymentAttempt.findById(refundLifecycleAttempt._id).lean();
    assert.equal(lifecycleState.refundedAmountPaise, 5000);
    assert.equal(lifecycleState.refunds.length, 1);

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
      stockState: "reserved",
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
    const failedOrderAfterWebhook = await Order.findById(failedOrder._id).lean();
    assert.equal(failedOrderAfterWebhook.status, "Cancelled");
    assert.equal(failedOrderAfterWebhook.stockState, "released");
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
    await PaymentAttempt.deleteMany({ _id: { $in: [failedAttempt._id, cancelledAttempt._id] } });
    await Order.deleteMany({ _id: { $in: [failedOrder._id, cancelledOrder._id] } });
    await Product.deleteOne({ _id: failedProduct._id });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await PaymentAttempt.deleteOne({ _id: attempt._id });
    if (lateAttempt) await PaymentAttempt.deleteOne({ _id: lateAttempt._id });
    if (refundLifecycleAttempt) await PaymentAttempt.deleteOne({ _id: refundLifecycleAttempt._id });
    await Order.deleteMany({ _id: { $in: [order._id, ...(lateOrder ? [lateOrder._id] : []), ...(refundLifecycleOrder ? [refundLifecycleOrder._id] : [])] } });
    await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret;
  }
});


test("Razorpay checkout verification validates callback signatures and is idempotent", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI replica-set MongoDB service");
  const previousSecret = process.env.RAZORPAY_KEY_SECRET;
  const previousMode = process.env.RAZORPAY_MODE;
  const keySecret = "karvio-ci-checkout-key-secret";
  process.env.RAZORPAY_KEY_SECRET = keySecret;
  process.env.RAZORPAY_MODE = "test";
  await mongoose.connect(uri);

  const suffix = `${process.pid}${Date.now()}`;
  const order = await Order.create({
    customer: {
      name: "KARVIO Verification Test",
      phone: "9876543210",
      address: "Test Street",
      city: "Hyderabad",
      state: "Telangana",
      pincode: "500001",
    },
    items: [{
      productId: new mongoose.Types.ObjectId(),
      name: "Verification test product",
      price: 125,
      size: "M",
      quantity: 1,
    }],
    subtotal: 125,
    shippingFee: 0,
    total: 125,
    paymentMethod: "Razorpay",
    paymentStatus: "PENDING",
    status: "Pending",
  });
  const razorpayOrderId = `order_${suffix}`;
  const razorpayPaymentId = `pay_${suffix}`;
  const attempt = await PaymentAttempt.create({
    orderId: order._id,
    amountPaise: 12500,
    currency: "INR",
    idempotencyKey: `verify-test-${suffix}`,
    razorpayOrderId,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    status: "CREATED",
  });

  const app = express();
  app.use(express.json());
  app.use("/api/v1/payments/razorpay", verificationRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const url = `http://127.0.0.1:${server.address().port}/api/v1/payments/razorpay/verify`;

  async function verify({ orderId = razorpayOrderId, paymentId = razorpayPaymentId, signature } = {}) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        attemptId: String(attempt._id),
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature ?? createCheckoutSignature({
          orderId,
          paymentId,
          keySecret,
        }),
      }),
    });
    return { status: response.status, body: await response.json() };
  }

  try {
    const invalidSignature = await verify({ signature: "0".repeat(64) });
    assert.equal(invalidSignature.status, 400);
    assert.equal((await PaymentAttempt.findById(attempt._id).lean()).status, "CREATED");

    const wrongOrder = await verify({ orderId: `order_wrong${suffix}` });
    assert.equal(wrongOrder.status, 409);
    assert.equal((await PaymentAttempt.findById(attempt._id).lean()).status, "CREATED");

    const verified = await verify();
    assert.equal(verified.status, 200);
    assert.equal(verified.body.success, true);
    assert.equal(verified.body.verified, true);
    assert.equal(verified.body.paymentStatus, "AUTHORIZED");

    const savedAttempt = await PaymentAttempt.findById(attempt._id).lean();
    assert.equal(savedAttempt.status, "AUTHORIZED");
    assert.equal(savedAttempt.razorpayPaymentId, razorpayPaymentId);
    assert.ok(savedAttempt.verifiedAt);

    const duplicate = await verify();
    assert.equal(duplicate.status, 200);
    assert.equal(duplicate.body.paymentStatus, "AUTHORIZED");
    assert.equal((await PaymentAttempt.findById(attempt._id).lean()).razorpayPaymentId, razorpayPaymentId);

    const differentPayment = await verify({ paymentId: `pay_other${suffix}` });
    assert.equal(differentPayment.status, 409);
    assert.equal((await PaymentAttempt.findById(attempt._id).lean()).razorpayPaymentId, razorpayPaymentId);

    const savedOrder = await Order.findById(order._id).lean();
    assert.equal(savedOrder.paymentStatus, "PENDING");
    assert.equal(savedOrder.status, "Pending");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await PaymentAttempt.deleteOne({ _id: attempt._id });
    await Order.deleteOne({ _id: order._id });
    await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previousSecret;
    if (previousMode === undefined) delete process.env.RAZORPAY_MODE;
    else process.env.RAZORPAY_MODE = previousMode;
  }
});
