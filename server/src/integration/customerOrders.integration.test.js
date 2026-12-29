const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const Order = require("../models/Order");
const Product = require("../models/Product");
const customerRoutes = require("../routes/customerRoutes");
const orderRoutes = require("../routes/orderRoutes");
const { signAccessToken } = require("../utils/customerAuth");

test("customer order history is private, paginated, and excludes delivery details", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB service");

  const previousSecret = process.env.CUSTOMER_JWT_SECRET;
  process.env.CUSTOMER_JWT_SECRET = "karvio-ci-customer-secret-at-least-32-bytes-long";
  const suffix = `${process.pid}-${Date.now()}`;
  const customerIds = [];
  const orderIds = [];
  const productIds = [];
  let server;

  try {
    await mongoose.connect(uri);
    await Promise.all([Customer.init(), Order.init()]);

    const [customerA, customerB] = await Customer.create([
      {
        name: "Customer A",
        email: `customer-a-${suffix}@example.test`,
        phone: "9876543211",
        passwordHash: "test-only-hash",
      },
      {
        name: "Customer B",
        email: `customer-b-${suffix}@example.test`,
        phone: "9876543212",
        passwordHash: "test-only-hash",
      },
    ]);
    customerIds.push(customerA._id, customerB._id);

    const orderPayload = (customer, label) => ({
      customerId: customer._id,
      customer: {
        name: label,
        phone: customer.phone,
        address: "Private Test Address",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [{
        productId: new mongoose.Types.ObjectId(),
        sellerId: new mongoose.Types.ObjectId(),
        commissionRateBps: 850,
        name: `${label} Test Product`,
        image: "https://example.test/product.jpg",
        price: 499,
        size: "M",
        quantity: 1,
      }],
      subtotal: 499,
      shippingFee: 99,
      total: 598,
      paymentMethod: "COD",
      status: "Pending",
    });

    const createdOrders = await Order.create([
      orderPayload(customerA, "Customer A"),
      orderPayload(customerB, "Customer B"),
      orderPayload(customerB, "Customer B Second"),
    ]);
    orderIds.push(...createdOrders.map((order) => order._id));

    const app = express();
    app.set("trust proxy", true);
    app.use(express.json());
    app.use("/api/v1/customers", customerRoutes);
    app.use("/api/v1/orders", orderRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const serverBase = `http://127.0.0.1:${server.address().port}`;
    const guestCheckout = await fetch(serverBase + "/api/v1/orders", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.77" },
      body: JSON.stringify({}),
    });
    assert.equal(guestCheckout.status, 400, "guest checkout must remain reachable without a customer token");

    const invalidSessionCheckout = await fetch(serverBase + "/api/v1/orders", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer invalid-token", "x-forwarded-for": "198.51.100.77" },
      body: JSON.stringify({}),
    });
    assert.equal(invalidSessionCheckout.status, 401, "invalid customer sessions must not downgrade to guest checkout");

    const authenticatedCheckoutValidation = await fetch(serverBase + "/api/v1/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${signAccessToken(customerA._id)}`,
        "x-forwarded-for": "198.51.100.77",
      },
      body: JSON.stringify({}),
    });
    assert.equal(authenticatedCheckoutValidation.status, 400, "valid customer sessions should reach checkout validation");

    const checkoutProduct = await Product.create({
      name: "Authenticated Checkout Test Product",
      slug: `authenticated-checkout-${suffix}`,
      category: "Testing",
      price: 499,
      image: "https://example.test/checkout-product.jpg",
      sizes: ["M"],
      stock: 5,
      active: true,
    });
    productIds.push(checkoutProduct._id);

    const authenticatedCheckout = await fetch(serverBase + "/api/v1/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${signAccessToken(customerA._id)}`,
        "x-forwarded-for": "198.51.100.77",
      },
      body: JSON.stringify({
        customerName: "Authenticated Customer A",
        phone: customerA.phone,
        shippingAddress: "Private Checkout Address",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
        // A malicious client-supplied ID must never override the verified token identity.
        customerId: customerB._id,
        items: [{ productId: checkoutProduct._id, quantity: 1, size: "M" }],
      }),
    });
    assert.equal(authenticatedCheckout.status, 201, "valid customer should be able to complete checkout");
    const checkoutBody = await authenticatedCheckout.json();
    assert.equal(checkoutBody.success, true);
    const persistedCheckoutOrder = await Order.findById(checkoutBody.order.id).lean();
    assert.ok(persistedCheckoutOrder, "successful checkout must persist an order");
    orderIds.push(persistedCheckoutOrder._id);
    assert.equal(String(persistedCheckoutOrder.customerId), String(customerA._id));
    assert.notEqual(String(persistedCheckoutOrder.customerId), String(customerB._id));
    assert.equal(await Product.findById(checkoutProduct._id).then((product) => product.stock), 4);

    const base = `http://127.0.0.1:${server.address().port}/api/v1/customers`;
    const requestOrders = async (token, query = "") => {
      const response = await fetch(`${base}/orders${query}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      return { status: response.status, body: await response.json() };
    };

    const unauthenticated = await fetch(base + "/orders");
    assert.equal(unauthenticated.status, 401);

    const outOfRangeSafePage = await fetch(base + "/orders?page=9007199254740991", {
      headers: { authorization: `Bearer ${signAccessToken(customerA._id)}` },
    });
    assert.equal(outOfRangeSafePage.status, 400, "very large safe-integer pages must be rejected before MongoDB skip");

    for (const query of ["?limit=abc", "?page=1.5", "?page=9007199254740992", "?limit=-1"]) {
      const invalidPagination = await fetch(base + "/orders" + query, {
        headers: { authorization: `Bearer ${signAccessToken(customerA._id)}` },
      });
      assert.equal(invalidPagination.status, 400, `invalid pagination query should be rejected: ${query}`);
    }

    const resultA = await requestOrders(signAccessToken(customerA._id));
    assert.equal(resultA.status, 200);
    assert.equal(resultA.body.pagination.total, 2);
    assert.equal(resultA.body.orders.length, 2);
    const seededCustomerOrder = resultA.body.orders.find((order) => String(order._id) === String(createdOrders[0]._id));
    const authenticatedCustomerOrder = resultA.body.orders.find((order) => String(order._id) === String(persistedCheckoutOrder._id));
    assert.ok(seededCustomerOrder, "customer A should see the seeded order");
    assert.ok(authenticatedCustomerOrder, "customer A should see the order created through authenticated checkout");
    assert.equal(seededCustomerOrder.items[0].name, "Customer A Test Product");
    assert.equal(authenticatedCustomerOrder.items[0].name, "Authenticated Checkout Test Product");

    const malformedPage = await requestOrders(signAccessToken(customerB._id), "?page=1oops");
    assert.equal(malformedPage.status, 400, "malformed page values must be rejected");
    const fractionalLimit = await requestOrders(signAccessToken(customerB._id), "?limit=1.5");
    assert.equal(fractionalLimit.status, 400, "fractional page sizes must be rejected");
    const unsafePage = await requestOrders(signAccessToken(customerB._id), "?page=9007199254740992");
    assert.equal(unsafePage.status, 400, "unsafe page values must be rejected");

    const resultB = await requestOrders(signAccessToken(customerB._id), "?limit=1&page=1");
    assert.equal(resultB.status, 200);
    assert.equal(resultB.body.pagination.total, 2);
    assert.equal(resultB.body.orders.length, 1);
    assert.equal(resultB.body.pagination.pages, 2);
    assert.notEqual(String(resultB.body.orders[0]._id), String(createdOrders[0]._id));

    const customerBToken = signAccessToken(customerB._id, customerB.sessionVersion ?? 0);
    const logoutResponse = await fetch(base + "/logout", {
      method: "POST",
      headers: { authorization: `Bearer ${customerBToken}` },
    });
    assert.equal(logoutResponse.status, 200, "customer logout should revoke the active token");
    const revokedSessionResponse = await fetch(base + "/me", {
      headers: { authorization: `Bearer ${customerBToken}` },
    });
    assert.equal(revokedSessionResponse.status, 401, "a revoked customer token must no longer access the profile");

    const serializedOrder = JSON.stringify(seededCustomerOrder);
    for (const privateValue of [
      "Private Test Address",
      customerA.phone,
      "commissionRateBps",
      "sellerId",
    ]) {
      assert.equal(serializedOrder.includes(privateValue), false, `order history must not expose ${privateValue}`);
    }
    assert.equal(resultA.body.orders[0].customer, undefined);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      if (orderIds.length) await Order.deleteMany({ _id: { $in: orderIds } });
      if (productIds.length) await Product.deleteMany({ _id: { $in: productIds } });
      if (customerIds.length) await Customer.deleteMany({ _id: { $in: customerIds } });
      await mongoose.disconnect();
    }
    if (previousSecret === undefined) delete process.env.CUSTOMER_JWT_SECRET;
    else process.env.CUSTOMER_JWT_SECRET = previousSecret;
  }
});


test("authenticated checkout persists verified customer ownership and guest checkout stays unlinked", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI replica-set MongoDB service");
  const previousSecret = process.env.CUSTOMER_JWT_SECRET;
  process.env.CUSTOMER_JWT_SECRET = "karvio-ci-customer-secret-at-least-32-bytes-long";
  const suffix = `checkout-${process.pid}-${Date.now()}`;
  let server;
  let customer;
  let otherCustomer;
  let product;
  const createdOrderIds = [];
  const checkoutTestIp = "198.51.100.44";

  try {
    await mongoose.connect(uri);
    const [createdCustomer, createdOtherCustomer] = await Customer.create([
      {
        name: "Authenticated Checkout Customer",
        email: `${suffix}@example.test`,
        phone: "9876543221",
        passwordHash: "test-only-hash",
      },
      {
        name: "Different Checkout Customer",
        email: `other-${suffix}@example.test`,
        phone: "9876543222",
        passwordHash: "test-only-hash",
      },
    ]);
    customer = createdCustomer;
    otherCustomer = createdOtherCustomer;
    product = await Product.create({
      name: "KARVIO Authenticated Checkout Test Product",
      slug: `karvio-auth-checkout-${suffix}`,
      category: "Testing",
      price: 499,
      stock: 5,
      sizes: ["M"],
      active: true,
    });

    const app = express();
    app.set("trust proxy", true);
    app.use(express.json());
    app.use("/api/v1/customers", customerRoutes);
    app.use("/api/v1/orders", orderRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const checkoutPayload = {
      customerName: customer.name,
      phone: customer.phone,
      shippingAddress: "Private Checkout Test Address",
      city: "Hyderabad",
      state: "Telangana",
      pincode: "500001",
      items: [{ productId: String(product._id), quantity: 1, size: "M" }],
      // This attacker-controlled value must never determine order ownership.
      customerId: String(otherCustomer._id),
    };

    const authenticatedResponse = await fetch(`${base}/api/v1/orders`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${signAccessToken(customer._id)}`,
        "x-forwarded-for": checkoutTestIp,
      },
      body: JSON.stringify(checkoutPayload),
    });
    const authenticatedBody = await authenticatedResponse.json();
    assert.equal(authenticatedResponse.status, 201, JSON.stringify(authenticatedBody));
    assert.equal(authenticatedBody.success, true);

    const authenticatedOrder = await Order.findById(authenticatedBody.order.id).lean();
    assert.ok(authenticatedOrder);
    createdOrderIds.push(authenticatedOrder._id);
    assert.equal(String(authenticatedOrder.customerId), String(customer._id));
    assert.notEqual(String(authenticatedOrder.customerId), String(otherCustomer._id));

    const ownHistoryResponse = await fetch(`${base}/api/v1/customers/orders`, {
      headers: { authorization: `Bearer ${signAccessToken(customer._id)}` },
    });
    const ownHistory = await ownHistoryResponse.json();
    assert.equal(ownHistoryResponse.status, 200);
    assert.equal(ownHistory.pagination.total, 1);
    assert.equal(String(ownHistory.orders[0]._id), String(authenticatedOrder._id));

    const otherHistoryResponse = await fetch(`${base}/api/v1/customers/orders`, {
      headers: { authorization: `Bearer ${signAccessToken(otherCustomer._id)}` },
    });
    const otherHistory = await otherHistoryResponse.json();
    assert.equal(otherHistoryResponse.status, 200);
    assert.equal(otherHistory.pagination.total, 0);
    assert.equal(otherHistory.orders.length, 0);

    const guestPayload = {
      ...checkoutPayload,
      customerName: "KARVIO Guest Checkout",
      phone: "9876543223",
    };
    delete guestPayload.customerId;
    const guestResponse = await fetch(`${base}/api/v1/orders`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": checkoutTestIp },
      body: JSON.stringify(guestPayload),
    });
    const guestBody = await guestResponse.json();
    assert.equal(guestResponse.status, 201, JSON.stringify(guestBody));
    const guestOrder = await Order.findById(guestBody.order.id).lean();
    assert.ok(guestOrder);
    createdOrderIds.push(guestOrder._id);
    assert.equal(guestOrder.customerId, null);
    assert.equal((await Product.findById(product._id).lean()).stock, 3);

    // Simulate order persistence failing after the inventory decrement. The
    // transaction must roll back the stock update rather than oversell.
    const originalOrderCreate = Order.create;
    try {
      Order.create = async () => {
        throw new Error("simulated order persistence failure");
      };
      const failedCheckoutResponse = await fetch(`${base}/api/v1/orders`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": checkoutTestIp,
        },
        body: JSON.stringify({
          ...guestPayload,
          customerName: "KARVIO Rollback Test",
        }),
      });
      assert.equal(failedCheckoutResponse.status, 500);
      assert.equal(
        (await Product.findById(product._id).lean()).stock,
        3,
        "failed order persistence must roll back the inventory decrement"
      );
    } finally {
      Order.create = originalOrderCreate;
    }
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (createdOrderIds.length) await Order.deleteMany({ _id: { $in: createdOrderIds } });
    if (product) await Product.deleteOne({ _id: product._id });
    if (customer || otherCustomer) {
      await Customer.deleteMany({ _id: { $in: [customer?._id, otherCustomer?._id].filter(Boolean) } });
    }
    if (mongoose.connection.readyState === 1) await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.CUSTOMER_JWT_SECRET;
    else process.env.CUSTOMER_JWT_SECRET = previousSecret;
  }
});
