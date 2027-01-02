const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Order = require("../models/Order");
const PaymentAttempt = require("../models/PaymentAttempt");
const checkoutRoutes = require("../routes/orderRoutes");
const razorpayCheckoutRoutes = require("../routes/razorpayPaymentRoutes");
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
  app.use("/api/v1/razorpay", razorpayCheckoutRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const rateLimitCollection = mongoose.connection.collection("seller_rate_limits");
  const checkoutRateLimitKey = createRateLimitKey("checkout", "127.0.0.1");
  await rateLimitCollection.deleteOne({ key: checkoutRateLimitKey });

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
      { ...payload, customerName: "N".repeat(121) },
      { ...payload, shippingAddress: "A".repeat(301) },
      { ...payload, city: "C".repeat(101) },
      { ...payload, state: "S".repeat(101) },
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
    
    // Razorpay rollback must release a reserved order exactly once under
    // concurrent and repeated calls.
    const rollbackOrder = await Order.create({
      customer: {
        name: "KARVIO Razorpay Rollback",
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
      paymentMethod: "Razorpay",
      paymentStatus: "PENDING",
      status: "Pending",
      stockState: "reserved",
    });
    const rollbackAttempt = await PaymentAttempt.create({
      orderId: rollbackOrder._id,
      amountPaise: 10000,
      currency: "INR",
      idempotencyKey: `rollback-${suffix}-001`,
      razorpayReceipt: `rollback-${suffix}`,
      expiresAt: new Date(Date.now() + 60_000),
      status: "CREATED",
    });
    // This stock value represents the already-reserved state (4 remaining).
    await Product.updateOne({ _id: product._id }, { $set: { stock: 4 } });
    const rollback = () => razorpayCheckoutRoutes.rollbackUninitialisedAttempt(
      rollbackAttempt._id,
      rollbackOrder._id
    );
    await Promise.all([rollback(), rollback()]);
    await rollback();
    assert.equal((await Product.findById(product._id).lean()).stock, 5);
    assert.equal((await Order.findById(rollbackOrder._id).lean()).status, "Cancelled");
    assert.equal((await Order.findById(rollbackOrder._id).lean()).stockState, "released");
    assert.equal((await Order.findById(rollbackOrder._id).lean()).paymentStatus, "FAILED");
    assert.equal((await PaymentAttempt.findById(rollbackAttempt._id).lean()).status, "FAILED");

    // A stock-write failure must roll back both state transitions and every
    // inventory change, allowing a later retry to complete safely.
    const retryOrder = await Order.create({
      customer: {
        name: "KARVIO Razorpay Retry",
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
      paymentMethod: "Razorpay",
      paymentStatus: "PENDING",
      status: "Pending",
      stockState: "reserved",
    });
    const retryAttempt = await PaymentAttempt.create({
      orderId: retryOrder._id,
      amountPaise: 10000,
      currency: "INR",
      idempotencyKey: `retry-${suffix}-001`,
      razorpayReceipt: `retry-${suffix}`,
      expiresAt: new Date(Date.now() + 60_000),
      status: "CREATED",
    });
    await Product.updateOne({ _id: product._id }, { $set: { stock: 4 } });
    const originalBulkWrite = Product.bulkWrite;
    Product.bulkWrite = async () => {
      throw new Error("simulated stock restoration failure");
    };
    try {
      await assert.rejects(razorpayCheckoutRoutes.rollbackUninitialisedAttempt(
        retryAttempt._id,
        retryOrder._id
      ), /simulated stock restoration failure/);
    } finally {
      Product.bulkWrite = originalBulkWrite;
    }
    assert.equal((await Product.findById(product._id).lean()).stock, 4);
    assert.equal((await Order.findById(retryOrder._id).lean()).stockState, "reserved");
    assert.equal((await PaymentAttempt.findById(retryAttempt._id).lean()).status, "CREATED");
    await razorpayCheckoutRoutes.rollbackUninitialisedAttempt(retryAttempt._id, retryOrder._id);
    assert.equal((await Product.findById(product._id).lean()).stock, 5);
    assert.equal((await Order.findById(retryOrder._id).lean()).stockState, "released");
    assert.equal((await PaymentAttempt.findById(retryAttempt._id).lean()).status, "FAILED");


    // If an admin cancellation wins the race against Razorpay order creation,
    // linking the provider order must not return a payable checkout session.
    const cancelledDuringCheckoutOrder = await Order.create({
      customer: {
        name: "KARVIO Cancelled During Checkout",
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
      paymentMethod: "Razorpay",
      paymentStatus: "PENDING",
      status: "Cancelled",
      stockState: "released",
    });
    const cancelledDuringCheckoutAttempt = await PaymentAttempt.create({
      orderId: cancelledDuringCheckoutOrder._id,
      amountPaise: 10000,
      currency: "INR",
      idempotencyKey: `cancelled-race-${suffix}-001`,
      razorpayReceipt: `cancelled-race-${suffix}`,
      expiresAt: new Date(Date.now() + 60_000),
      status: "CREATED",
    });
    const checkoutAvailable = await razorpayCheckoutRoutes.linkProviderOrder({
      attemptId: cancelledDuringCheckoutAttempt._id,
      orderId: cancelledDuringCheckoutOrder._id,
      providerOrderId: `order_cancelrace${Date.now()}`,
    });
    const cancelledAttemptAfterLink = await PaymentAttempt.findById(cancelledDuringCheckoutAttempt._id).lean();
    assert.equal(checkoutAvailable, false);
    assert.equal(cancelledAttemptAfterLink.status, "CANCELLED");
    assert.equal(cancelledAttemptAfterLink.failureCode, "ORDER_CANCELLED_DURING_PROVIDER_CREATION");
    assert.ok(cancelledAttemptAfterLink.razorpayOrderId);
    assert.equal((await Order.findById(cancelledDuringCheckoutOrder._id).lean()).status, "Cancelled");
    assert.equal((await Product.findById(product._id).lean()).stock, 5);

    // Checkout attempts are limited per client IP after request validation.
    // Three valid checkout attempts above already consumed three limiter hits; 17 more reach the limit of 20.
    // The next valid attempt must receive HTTP 429.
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
    const testOrders = await Order.find({ "items.productId": product._id }).select("_id").lean();
    await PaymentAttempt.deleteMany({ orderId: { $in: testOrders.map((item) => item._id) } });
    await Order.deleteMany({ "items.productId": product._id });
    await mongoose.disconnect();
    if (previousAdminSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = previousAdminSecret;
  }
});
