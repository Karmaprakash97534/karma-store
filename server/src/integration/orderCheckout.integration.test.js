const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Order = require("../models/Order");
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

    // A lost response followed by a retry with the same key must return the
    // original order and must not decrement stock or create another order.
    const idempotencyKey = "9b7d2e2a-0c1a-4e55-9a7d-1c2b3d4e5f60";
    async function placeIdempotentOrder() {
      const response = await fetch(baseUrl + "/api/v1/orders/", {
        method: "POST",
        headers: { "content-type": "application/json", "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(payload),
      });
      return { status: response.status, body: await response.json() };
    }
    const firstIdempotent = await placeIdempotentOrder();
    assert.equal(firstIdempotent.status, 201);
    assert.equal((await Product.findById(product._id).lean()).stock, 0);
    const replayedIdempotent = await placeIdempotentOrder();
    assert.equal(replayedIdempotent.status, 200);
    assert.equal(replayedIdempotent.body.idempotentReplay, true);
    assert.equal(replayedIdempotent.body.order.id, firstIdempotent.body.order.id);
    assert.equal(await Order.countDocuments({ idempotencyKey }), 1);
    assert.equal((await Product.findById(product._id).lean()).stock, 0);

    const conflictingReplayResponse = await fetch(baseUrl + "/api/v1/orders/", {
      method: "POST",
      headers: { "content-type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ ...payload, customerName: "Different customer" }),
    });
    assert.equal(conflictingReplayResponse.status, 409);

    // Two simultaneous requests with the same key and payload must converge
    // on one persisted order, even when both requests pass the initial lookup.
    await Product.updateOne({ _id: product._id }, { $set: { stock: 1 } });
    const concurrentIdempotencyKey = "6c8f2d1a-7b4e-4f91-8a2c-3d5e6f708192";
    async function placeConcurrentIdempotentOrder() {
      const response = await fetch(baseUrl + "/api/v1/orders/", {
        method: "POST",
        headers: { "content-type": "application/json", "Idempotency-Key": concurrentIdempotencyKey },
        body: JSON.stringify(payload),
      });
      return { status: response.status, body: await response.json() };
    }
    const concurrentReplays = await Promise.all([
      placeConcurrentIdempotentOrder(),
      placeConcurrentIdempotentOrder(),
    ]);
    assert.ok(
      concurrentReplays.every((result) => [200, 201].includes(result.status)),
      JSON.stringify(concurrentReplays)
    );
    assert.equal(concurrentReplays.filter((result) => result.status === 201).length, 1);
    assert.equal(concurrentReplays.filter((result) => result.status === 200).length, 1);
    assert.equal(
      concurrentReplays[0].body.order.id,
      concurrentReplays[1].body.order.id,
      "concurrent retries must return the same order"
    );
    assert.equal(await Order.countDocuments({ idempotencyKey: concurrentIdempotencyKey }), 1);
    assert.equal((await Product.findById(product._id).lean()).stock, 0);

    // Checkout attempts are limited per client IP after request validation.
    // Six checkout attempts above reached the limiter; 14 more reach the
    // configured limit of 20, and the next attempt must receive HTTP 429.
    const rateLimitCollection = mongoose.connection.collection("seller_rate_limits");
    const checkoutRateLimitKey = createRateLimitKey("checkout", "::ffff:127.0.0.1");
    await rateLimitCollection.deleteOne({ key: checkoutRateLimitKey });
    for (let attempt = 0; attempt < 14; attempt += 1) {
      const limited = await placeOrder({
        ...payload,
        items: [{ productId: String(product._id), quantity: 1, size: "M" }],
      });
      assert.notEqual(limited.status, 429, `attempt ${attempt + 7} should remain within the limit`);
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
    await Order.deleteMany({ "items.productId": product._id });
    await mongoose.disconnect();
    if (previousAdminSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = previousAdminSecret;
  }
});
