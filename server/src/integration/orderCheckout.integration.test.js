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

    // A Razorpay attempt with an unknown provider outcome must block admin
    // cancellation and stock restoration until reconciliation marks it terminal.
    const razorpayProduct = await Product.create({
      name: "Razorpay cancellation guard product",
      slug: `razorpay-cancel-guard-${suffix}`,
      category: "Testing",
      price: 250,
      stock: 0,
      sizes: ["M"],
      active: true,
    });
    const razorpayOrder = await Order.create({
      customer: {
        name: "KARVIO Razorpay Cancellation Test",
        phone: "9876543210",
        address: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [{
        productId: razorpayProduct._id,
        name: razorpayProduct.name,
        price: razorpayProduct.price,
        size: "M",
        quantity: 1,
      }],
      subtotal: 250,
      shippingFee: 0,
      total: 250,
      paymentMethod: "Razorpay",
      status: "Pending",
      paymentStatus: "PENDING",
    });
    const razorpayAttempt = await PaymentAttempt.create({
      orderId: razorpayOrder._id,
      amountPaise: 25000,
      idempotencyKey: `razorpay-cancel-guard-${suffix}`,
      razorpayOrderId: `order_cancel_guard_${suffix}`,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    const blockedCancellation = await fetch(`${baseUrl}/api/v1/orders/${razorpayOrder._id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...adminAuthorization },
      body: JSON.stringify({ status: "Cancelled" }),
    });
    assert.equal(blockedCancellation.status, 409);
    assert.equal((await Order.findById(razorpayOrder._id).lean()).status, "Pending");
    assert.equal((await Product.findById(razorpayProduct._id).lean()).stock, 0,
      "unresolved Razorpay attempt must retain its reserved stock");

    await PaymentAttempt.updateOne({ _id: razorpayAttempt._id }, { $set: { status: "EXPIRED" } });
    const resolvedCancellation = await fetch(`${baseUrl}/api/v1/orders/${razorpayOrder._id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...adminAuthorization },
      body: JSON.stringify({ status: "Cancelled" }),
    });
    assert.equal(resolvedCancellation.status, 200);
    assert.equal((await Order.findById(razorpayOrder._id).lean()).status, "Cancelled");
    assert.equal((await Product.findById(razorpayProduct._id).lean()).stock, 1,
      "stock can be restored after the payment attempt is terminal");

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
    await PaymentAttempt.deleteMany({ orderId: { $exists: true }, idempotencyKey: { $regex: `^razorpay-cancel-guard-${suffix}const test = require("node:test");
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

    // A Razorpay attempt with an unknown provider outcome must block admin
    // cancellation and stock restoration until reconciliation marks it terminal.
    const razorpayProduct = await Product.create({
      name: "Razorpay cancellation guard product",
      slug: `razorpay-cancel-guard-${suffix}`,
      category: "Testing",
      price: 250,
      stock: 0,
      sizes: ["M"],
      active: true,
    });
    const razorpayOrder = await Order.create({
      customer: {
        name: "KARVIO Razorpay Cancellation Test",
        phone: "9876543210",
        address: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [{
        productId: razorpayProduct._id,
        name: razorpayProduct.name,
        price: razorpayProduct.price,
        size: "M",
        quantity: 1,
      }],
      subtotal: 250,
      shippingFee: 0,
      total: 250,
      paymentMethod: "Razorpay",
      status: "Pending",
      paymentStatus: "PENDING",
    });
    const razorpayAttempt = await PaymentAttempt.create({
      orderId: razorpayOrder._id,
      amountPaise: 25000,
      idempotencyKey: `razorpay-cancel-guard-${suffix}`,
      razorpayOrderId: `order_cancel_guard_${suffix}`,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    const blockedCancellation = await fetch(`${baseUrl}/api/v1/orders/${razorpayOrder._id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...adminAuthorization },
      body: JSON.stringify({ status: "Cancelled" }),
    });
    assert.equal(blockedCancellation.status, 409);
    assert.equal((await Order.findById(razorpayOrder._id).lean()).status, "Pending");
    assert.equal((await Product.findById(razorpayProduct._id).lean()).stock, 0,
      "unresolved Razorpay attempt must retain its reserved stock");

    await PaymentAttempt.updateOne({ _id: razorpayAttempt._id }, { $set: { status: "EXPIRED" } });
    const resolvedCancellation = await fetch(`${baseUrl}/api/v1/orders/${razorpayOrder._id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...adminAuthorization },
      body: JSON.stringify({ status: "Cancelled" }),
    });
    assert.equal(resolvedCancellation.status, 200);
    assert.equal((await Order.findById(razorpayOrder._id).lean()).status, "Cancelled");
    assert.equal((await Product.findById(razorpayProduct._id).lean()).stock, 1,
      "stock can be restored after the payment attempt is terminal");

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
 } });
    await Order.deleteMany({ "items.productId": { $in: [product._id] } });
    await Product.deleteMany({ _id: { $in: [product._id] }, slug: { $regex: `^atomic-checkout-${suffix}const test = require("node:test");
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

    // A Razorpay attempt with an unknown provider outcome must block admin
    // cancellation and stock restoration until reconciliation marks it terminal.
    const razorpayProduct = await Product.create({
      name: "Razorpay cancellation guard product",
      slug: `razorpay-cancel-guard-${suffix}`,
      category: "Testing",
      price: 250,
      stock: 0,
      sizes: ["M"],
      active: true,
    });
    const razorpayOrder = await Order.create({
      customer: {
        name: "KARVIO Razorpay Cancellation Test",
        phone: "9876543210",
        address: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [{
        productId: razorpayProduct._id,
        name: razorpayProduct.name,
        price: razorpayProduct.price,
        size: "M",
        quantity: 1,
      }],
      subtotal: 250,
      shippingFee: 0,
      total: 250,
      paymentMethod: "Razorpay",
      status: "Pending",
      paymentStatus: "PENDING",
    });
    const razorpayAttempt = await PaymentAttempt.create({
      orderId: razorpayOrder._id,
      amountPaise: 25000,
      idempotencyKey: `razorpay-cancel-guard-${suffix}`,
      razorpayOrderId: `order_cancel_guard_${suffix}`,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    const blockedCancellation = await fetch(`${baseUrl}/api/v1/orders/${razorpayOrder._id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...adminAuthorization },
      body: JSON.stringify({ status: "Cancelled" }),
    });
    assert.equal(blockedCancellation.status, 409);
    assert.equal((await Order.findById(razorpayOrder._id).lean()).status, "Pending");
    assert.equal((await Product.findById(razorpayProduct._id).lean()).stock, 0,
      "unresolved Razorpay attempt must retain its reserved stock");

    await PaymentAttempt.updateOne({ _id: razorpayAttempt._id }, { $set: { status: "EXPIRED" } });
    const resolvedCancellation = await fetch(`${baseUrl}/api/v1/orders/${razorpayOrder._id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...adminAuthorization },
      body: JSON.stringify({ status: "Cancelled" }),
    });
    assert.equal(resolvedCancellation.status, 200);
    assert.equal((await Order.findById(razorpayOrder._id).lean()).status, "Cancelled");
    assert.equal((await Product.findById(razorpayProduct._id).lean()).stock, 1,
      "stock can be restored after the payment attempt is terminal");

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
 } });
    await Order.deleteMany({ _id: { $in: [razorpayOrder?._id].filter(Boolean) } });
    await Product.deleteOne({ _id: razorpayProduct?._id });
    await mongoose.disconnect();
    if (previousAdminSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = previousAdminSecret;
  }
});
