const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const Order = require("../models/Order");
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
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(guestCheckout.status, 400, "guest checkout must remain reachable without a customer token");

    const invalidSessionCheckout = await fetch(serverBase + "/api/v1/orders", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer invalid-token" },
      body: JSON.stringify({}),
    });
    assert.equal(invalidSessionCheckout.status, 401, "invalid customer sessions must not downgrade to guest checkout");

    const authenticatedCheckoutValidation = await fetch(serverBase + "/api/v1/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${signAccessToken(customerA._id)}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(authenticatedCheckoutValidation.status, 400, "valid customer sessions should reach checkout validation");

    const base = `http://127.0.0.1:${server.address().port}/api/v1/customers`;
    const requestOrders = async (token, query = "") => {
      const response = await fetch(`${base}/orders${query}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      return { status: response.status, body: await response.json() };
    };

    const unauthenticated = await fetch(base + "/orders");
    assert.equal(unauthenticated.status, 401);

    const resultA = await requestOrders(signAccessToken(customerA._id));
    assert.equal(resultA.status, 200);
    assert.equal(resultA.body.pagination.total, 1);
    assert.equal(resultA.body.orders.length, 1);
    assert.equal(String(resultA.body.orders[0]._id), String(createdOrders[0]._id));
    assert.equal(resultA.body.orders[0].items[0].name, "Customer A Test Product");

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

    const serializedOrder = JSON.stringify(resultA.body.orders[0]);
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
      if (customerIds.length) await Customer.deleteMany({ _id: { $in: customerIds } });
      await mongoose.disconnect();
    }
    if (previousSecret === undefined) delete process.env.CUSTOMER_JWT_SECRET;
    else process.env.CUSTOMER_JWT_SECRET = previousSecret;
  }
});
