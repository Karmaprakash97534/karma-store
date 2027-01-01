const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Order = require("../models/Order");
const PaymentAttempt = require("../models/PaymentAttempt");
const checkoutRoutes = require("../routes/orderRoutes");
const { signAdminToken } = require("../utils/adminAuth");
const { createRateLimitKey } = require("../utils/sellerRateLimit");

test("checkout atomically decrements stock and prevents overselling", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI replica-set MongoDB service");
  const previousAdminSecret = process.env.ADMIN_JWT_SECRET;
  process.env.ADMIN_JWT_SECRET = "karvio-ci-checkout-admin-secret-at-least-32-bytes";
  await mongoose.connect(uri);

  const suffix = `${process.pid}-${Date.now()}`;
  const product = await Product.create({
    name: "Atomic checkout test product",
    slug: `atomic-checkout-${suffix}`,
    category: "Testing",
    price: 100,
    stock: 1,
    sizes: ["M"],
    active: true,
  });
  const app = express();
  app.use(express.json());
  app.use("/api/v1/orders", checkoutRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const adminAuthorization = { authorization: `Bearer ${signAdminToken()}` };
  const payload = {
    customerName: "KARVIO Test Customer",
    phone: "9876543210",
    shippingAddress: "Test Street",
    city: "Hyderabad",
    state: "Telangana",
    pincode: "500001",
    items: [{ productId: String(product._id), quantity: 1, size: "M" }],
  };

  async function placeOrder(requestPayload = payload) {
    const response = await fetch(baseUrl + "/api/v1/orders/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(requestPayload),
    });
    return { status: response.status, body: await response.json() };
  }

  try {
    // Malformed customer/cart payloads must fail validation with HTTP 400,
    // before any transaction, stock reservation, or order write is attempted.
    const malformedPayloads = [
      { ...payload, customerName: 123 },
      { ...payload, phone: 9876543210 },
      { ...payload, phone: { value: "9876543210" } },
      { ...payload, pincode: 500001 },
      { ...payload, pincode: { value: "500001" } },
      { ...payload, items: [null] },
      { ...payload, items: [[]] },
      { ...payload, items: [{ productId: String(product._id), quantity: "1", size: "M" }] },
    ];
    for (const malformed of malformedPayloads) {
      const response = await placeOrder(malformed);
      assert.equal(response.status, 400, JSON.stringify(malformed));
      assert.equal(response.body.success, false);
    }
    assert.equal((await Product.findById(product._id).lean()).stock, 1);
    assert.equal(await Order.countDocuments({ "items.productId": product._id }), 0);

    const results = await Promise.all([placeOrder(), placeOrder()]);
    assert.equal(results.filter((result) => result.status === 201).length, 1);
    assert.equal(results.filter((result) => result.status === 409).length, 1);
    assert.equal(await Order.countDocuments({ "items.productId": product._id }), 1);
    const afterConcurrentCheckout = await Product.findById(product._id).lean();
    assert.equal(afterConcurrentCheckout.stock, 0);

    // Simulate an order persistence failure after the stock decrement. The
    // transaction must abort, leaving inventory unchanged.
    await Product.updateOne({ _id: product._id }, { $set: { stock: 1 } });
    const originalCreate = Order.create;
    Order.create = async () => {
      throw new Error("simulated order persistence failure");
    };
    try {
      const failed = await placeOrder();
      assert.equal(failed.status, 500);
    } finally {
      Order.create = originalCreate;
    }
    const afterAbort = await Product.findById(product._id).lean();
    assert.equal(afterAbort.stock, 1);
    assert.equal(await Order.countDocuments({ "items.productId": product._id }), 1);

    // Concurrent cancellation must restore inventory exactly once.
    await Product.updateOne({ _id: product._id }, { $set: { stock: 0 } });
    const cancellableOrder = await Order.create({
      customer: {
        name: "KARVIO Cancellation Test",
        phone: "9876543210",
        address: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [{
        productId: product._id,
        name: product.name,
        price: product.price,
        size: "M",
        quantity: 1,
      }],
      subtotal: 100,
      shippingFee: 0,
      total: 100,
      paymentMethod: "COD",
      status: "Pending",
    });
    async function cancelOrder() {
      const response = await fetch(`${baseUrl}/api/v1/orders/${cancellableOrder._id}/status`, {
        method: "PATCH",
        headers: { "content-type": "application/json", ...adminAuthorization },
        body: JSON.stringify({ status: "Cancelled" }),
      });
      return { status: response.status, body: await response.json() };
    }
    const cancellations = await Promise.all([cancelOrder(), cancelOrder()]);
    assert.ok(cancellations.every((result) => result.status === 200), JSON.stringify(cancellations));
    assert.equal((await Order.findById(cancellableOrder._id).lean()).status, "Cancelled");
    assert.equal((await Product.findById(product._id).lean()).stock, 1, "duplicate cancellation must not double-restock inventory");

    // A paid Razorpay order must be moved to refund review atomically with
    // cancellation and stock restoration; the payment must never remain PAID.
    await Product.updateOne({ _id: product._id }, { $set: { stock: 0 } });
    const paidOrder = await Order.create({
      customer: {
        name: "KARVIO Paid Cancellation Test",
        phone: "9876543210",
        address: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [{ productId: product._id, name: product.name, price: product.price, size: "M", quantity: 1 }],
      subtotal: 100,
      shippingFee: 0,
      total: 100,
      paymentMethod: "Razorpay",
      paymentStatus: "PAID",
      status: "Confirmed",
    });
    const paidAttempt = await PaymentAttempt.create({
      orderId: paidOrder._id,
      provider: "razorpay",
      status: "CAPTURED",
      amountPaise: 10000,
      currency: "INR",
      idempotencyKey: `paid-cancel-${suffix}`,
      razorpayOrderId: `order_paid_cancel_${suffix}`,
      razorpayPaymentId: `pay_paid_cancel_${suffix}`,
      expiresAt: new Date(Date.now() + 60_000),
      capturedAt: new Date(),
    });
    const paidCancellation = await fetch(`${baseUrl}/api/v1/orders/${paidOrder._id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...adminAuthorization },
      body: JSON.stringify({ status: "Cancelled" }),
    });
    assert.equal(paidCancellation.status, 200);
    const cancelledPaidOrder = await Order.findById(paidOrder._id).lean();
    const refundAttempt = await PaymentAttempt.findById(paidAttempt._id).lean();
    assert.equal(cancelledPaidOrder.status, "Cancelled");
    assert.equal(cancelledPaidOrder.paymentStatus, "REFUND_PENDING");
    assert.equal(refundAttempt.status, "REFUND_PENDING");
    assert.equal(refundAttempt.reconciliation.reason, "ADMIN_CANCELLED_AFTER_CAPTURE");
    assert.equal(refundAttempt.reconciliation.providerPaymentId, paidAttempt.razorpayPaymentId);
    assert.equal((await Product.findById(product._id).lean()).stock, 1);

    // A captured attempt with an amount that differs from the order total must
    // not permit cancellation or inventory restoration.
    await Product.updateOne({ _id: product._id }, { $set: { stock: 0 } });
    const mismatchedPaidOrder = await Order.create({
      customer: {
        name: "KARVIO Mismatched Payment Test",
        phone: "9876543210",
        address: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [{ productId: product._id, name: product.name, price: product.price, size: "M", quantity: 1 }],
      subtotal: 100,
      shippingFee: 0,
      total: 100,
      paymentMethod: "Razorpay",
      paymentStatus: "PAID",
      status: "Confirmed",
    });
    const mismatchedAttempt = await PaymentAttempt.create({
      orderId: mismatchedPaidOrder._id,
      provider: "razorpay",
      status: "CAPTURED",
      amountPaise: 9999,
      currency: "INR",
      idempotencyKey: `paid-cancel-mismatch-${suffix}`,
      razorpayOrderId: `order_paid_cancel_mismatch_${suffix}`,
      razorpayPaymentId: `pay_paid_cancel_mismatch_${suffix}`,
      expiresAt: new Date(Date.now() + 60_000),
      capturedAt: new Date(),
    });
    const rejectedCancellation = await fetch(`${baseUrl}/api/v1/orders/${mismatchedPaidOrder._id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...adminAuthorization },
      body: JSON.stringify({ status: "Cancelled" }),
    });
    assert.equal(rejectedCancellation.status, 409);
    const unchangedPaidOrder = await Order.findById(mismatchedPaidOrder._id).lean();
    const unchangedAttempt = await PaymentAttempt.findById(mismatchedAttempt._id).lean();
    assert.equal(unchangedPaidOrder.status, "Confirmed");
    assert.equal(unchangedPaidOrder.paymentStatus, "PAID");
    assert.equal(unchangedAttempt.status, "CAPTURED");
    assert.equal((await Product.findById(product._id).lean()).stock, 0, "rejected cancellation must not restore inventory");

    // Multiple captured attempts are ambiguous: cancellation must stop.
    const ambiguousOrder = await Order.create({
      customer: {
        name: "KARVIO Ambiguous Payment Test",
        phone: "9876543210",
        address: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [{ productId: product._id, name: product.name, price: product.price, size: "M", quantity: 1 }],
      subtotal: 100,
      shippingFee: 0,
      total: 100,
      paymentMethod: "Razorpay",
      paymentStatus: "PAID",
      status: "Confirmed",
    });
    await PaymentAttempt.create([
      {
        orderId: ambiguousOrder._id, provider: "razorpay", status: "CAPTURED",
        amountPaise: 10000, currency: "INR", idempotencyKey: `paid-cancel-ambiguous-a-${suffix}`,
        razorpayOrderId: `order_paid_cancel_ambiguous_a_${suffix}`,
        razorpayPaymentId: `pay_paid_cancel_ambiguous_a_${suffix}`,
        expiresAt: new Date(Date.now() + 60_000), capturedAt: new Date(),
      },
      {
        orderId: ambiguousOrder._id, provider: "razorpay", status: "CAPTURED",
        amountPaise: 10000, currency: "INR", idempotencyKey: `paid-cancel-ambiguous-b-${suffix}`,
        razorpayOrderId: `order_paid_cancel_ambiguous_b_${suffix}`,
        razorpayPaymentId: `pay_paid_cancel_ambiguous_b_${suffix}`,
        expiresAt: new Date(Date.now() + 60_000), capturedAt: new Date(),
      },
    ]);
    const ambiguousCancellation = await fetch(`${baseUrl}/api/v1/orders/${ambiguousOrder._id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...adminAuthorization },
      body: JSON.stringify({ status: "Cancelled" }),
    });
    assert.equal(ambiguousCancellation.status, 409);
    assert.equal((await Order.findById(ambiguousOrder._id).lean()).status, "Confirmed");
    assert.equal((await Product.findById(product._id).lean()).stock, 0);

    // A captured attempt without a provider payment ID is not reconcilable.
    const missingIdOrder = await Order.create({
      customer: {
        name: "KARVIO Missing Payment ID Test",
        phone: "9876543210",
        address: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [{ productId: product._id, name: product.name, price: product.price, size: "M", quantity: 1 }],
      subtotal: 100,
      shippingFee: 0,
      total: 100,
      paymentMethod: "Razorpay",
      paymentStatus: "PAID",
      status: "Confirmed",
    });
    await PaymentAttempt.create({
      orderId: missingIdOrder._id,
      provider: "razorpay",
      status: "CAPTURED",
      amountPaise: 10000,
      currency: "INR",
      idempotencyKey: `paid-cancel-no-payment-id-${suffix}`,
      razorpayOrderId: `order_paid_cancel_no_payment_id_${suffix}`,
      razorpayPaymentId: null,
      expiresAt: new Date(Date.now() + 60_000),
      capturedAt: new Date(),
    });
    const missingIdCancellation = await fetch(`${baseUrl}/api/v1/orders/${missingIdOrder._id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...adminAuthorization },
      body: JSON.stringify({ status: "Cancelled" }),
    });
    assert.equal(missingIdCancellation.status, 409);
    assert.equal((await Order.findById(missingIdOrder._id).lean()).status, "Confirmed");
    assert.equal((await Product.findById(product._id).lean()).stock, 0);

    // Checkout attempts are limited per client IP after request validation.
    // Three checkout attempts above reached the limiter; 17 more reach the
    // configured limit of 20, and the next attempt must receive HTTP 429.
    const rateLimitCollection = mongoose.connection.collection("seller_rate_limits");
    const checkoutRateLimitKey = createRateLimitKey("checkout", "::ffff:127.0.0.1");
    await rateLimitCollection.deleteOne({ key: checkoutRateLimitKey });
    for (let attempt = 0; attempt < 17; attempt += 1) {
      const limited = await placeOrder({
        ...payload,
        items: [{ productId: String(product._id), quantity: 1, size: "M" }],
      });
      assert.notEqual(limited.status, 429, `attempt ${attempt + 4} should remain within the limit`);
    }
    const blockedCheckout = await placeOrder();
    assert.equal(blockedCheckout.status, 429);
    const retryAfter = Number((await fetch(baseUrl + "/api/v1/orders/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    })).headers.get("retry-after"));
    assert.ok(Number.isInteger(retryAfter) && retryAfter > 0, "rate-limited checkout must provide Retry-After");
    await rateLimitCollection.deleteOne({ key: checkoutRateLimitKey });

  } finally {
    await new Promise((resolve) => server.close(resolve));
    await Product.deleteOne({ _id: product._id });
    const relatedOrderIds = await Order.find({ "items.productId": product._id }).distinct("_id");
    await PaymentAttempt.deleteMany({ orderId: { $in: relatedOrderIds } });
    await Order.deleteMany({ "items.productId": product._id });
    await mongoose.disconnect();
    if (previousAdminSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = previousAdminSecret;
  }
});
