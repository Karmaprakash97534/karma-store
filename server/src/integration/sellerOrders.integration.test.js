const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Order = require("../models/Order");
const Seller = require("../models/Seller");
const sellerRoutes = require("../routes/sellerRoutes");
const orderRoutes = require("../routes/orderRoutes");
const { signAccessToken } = require("../utils/sellerAuth");

test("checkout allocates seller suborders from database ownership and isolates seller fulfillment", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB service");
  const previousSecret = process.env.SELLER_JWT_SECRET;
  process.env.SELLER_JWT_SECRET = "karvio-ci-seller-order-secret-at-least-32-bytes";
  const suffix = `${process.pid}-${Date.now()}`;
  const sellerIds = [];
  const productIds = [];
  let orderId;
  let server;

  try {
    await mongoose.connect(uri);
    const sellerA = await Seller.create({
      applicationId: new mongoose.Types.ObjectId(),
      businessName: "Seller A Order Test",
      ownerName: "Seller A",
      email: `seller-a-${suffix}@example.test`,
      phone: "9876543210",
      status: "active",
    });
    const sellerB = await Seller.create({
      applicationId: new mongoose.Types.ObjectId(),
      businessName: "Seller B Order Test",
      ownerName: "Seller B",
      email: `seller-b-${suffix}@example.test`,
      phone: "9876543211",
      status: "active",
    });
    sellerIds.push(sellerA._id, sellerB._id);

    const productA = await Product.create({
      name: "Seller A Test Tee", slug: `seller-a-test-${suffix}`, category: "T-Shirts",
      price: 500, stock: 5, sizes: ["M"], active: true, sellerId: sellerA._id,
      approvalStatus: "approved",
    });
    const productB = await Product.create({
      name: "Seller B Test Tee", slug: `seller-b-test-${suffix}`, category: "T-Shirts",
      price: 700, stock: 5, sizes: ["L"], active: true, sellerId: sellerB._id,
      approvalStatus: "approved",
    });
    productIds.push(productA._id, productB._id);

    const app = express();
    app.use(express.json());
    app.use("/api/v1/orders", orderRoutes);
    app.use("/api/v1/sellers", sellerRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const tokenA = signAccessToken(sellerA._id);
    const tokenB = signAccessToken(sellerB._id);

    async function request(path, options = {}) {
      const response = await fetch(baseUrl + path, {
        ...options,
        headers: {
          ...(options.body ? { "content-type": "application/json" } : {}),
          ...(options.headers || {}),
        },
      });
      return { status: response.status, body: await response.json() };
    }

    const checkout = await request("/api/v1/orders", {
      method: "POST",
      body: JSON.stringify({
        customerName: "KARVIO Test Customer",
        phone: "9876543212",
        shippingAddress: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
        items: [
          { productId: String(productA._id), quantity: 1, size: "M", sellerId: String(sellerB._id), price: 1 },
          { productId: String(productB._id), quantity: 2, size: "L", sellerId: String(sellerA._id), price: 1 },
        ],
      }),
    });
    assert.equal(checkout.status, 201);
    orderId = checkout.body.order.id;

    const order = await Order.findById(orderId).lean();
    assert.equal(order.sellerOrders.length, 2);

    const tracking = await request(`/api/v1/orders/track/${orderId}?phone=9876543212`);
    assert.equal(tracking.status, 200);
    assert.equal(tracking.body.order.sellerOrders.length, 2);
    assert.ok(tracking.body.order.sellerOrders.every((entry) => typeof entry.sellerId.businessName === "string"));
    assert.equal(Object.hasOwn(tracking.body.order, "customer"), false, "tracking must not expose customer address or profile fields");
    const groupA = order.sellerOrders.find((entry) => String(entry.sellerId) === String(sellerA._id));
    const groupB = order.sellerOrders.find((entry) => String(entry.sellerId) === String(sellerB._id));
    assert.equal(groupA.items[0].productId.toString(), productA._id.toString());
    assert.equal(groupA.subtotal, 500);
    assert.equal(groupB.items[0].productId.toString(), productB._id.toString());
    assert.equal(groupB.subtotal, 1400);
    assert.equal(order.subtotal, 1900);
    assert.equal(order.status, "Pending");

    const inboxA = await request("/api/v1/sellers/me/orders", {
      headers: { authorization: `Bearer ${tokenA}` },
    });
    const inboxB = await request("/api/v1/sellers/me/orders", {
      headers: { authorization: `Bearer ${tokenB}` },
    });
    assert.equal(inboxA.status, 200);
    assert.equal(inboxB.status, 200);
    assert.equal(inboxA.body.count, 1);
    assert.equal(inboxB.body.count, 1);
    assert.equal(inboxA.body.orders[0].sellerOrder.items[0].name, "Seller A Test Tee");
    assert.equal(inboxB.body.orders[0].sellerOrder.items[0].name, "Seller B Test Tee");

    const skipStatus = await request(`/api/v1/sellers/me/orders/${orderId}/status`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: "Shipped" }),
    });
    assert.equal(skipStatus.status, 409);

    const advanceA = await request(`/api/v1/sellers/me/orders/${orderId}/status`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: "Confirmed" }),
    });
    assert.equal(advanceA.status, 200);
    assert.equal(advanceA.body.sellerOrder.status, "Confirmed");

    const trackingAfterSellerUpdate = await request(`/api/v1/orders/track/${orderId}?phone=9876543212`);
    assert.equal(trackingAfterSellerUpdate.status, 200);
    assert.ok(trackingAfterSellerUpdate.body.order.statusHistory.some(
      (event) => event.scope === "seller" && event.status === "Confirmed" && event.sellerId.businessName === "Seller A Order Test"
    ));

    const refreshed = await Order.findById(orderId).lean();
    assert.equal(refreshed.status, "Pending", "seller must not change parent order/payment status");
    assert.equal(refreshed.sellerOrders.find((entry) => String(entry.sellerId) === String(sellerB._id)).status, "Pending");
    assert.equal(refreshed.sellerOrders.find((entry) => String(entry.sellerId) === String(sellerA._id)).status, "Confirmed");

    await Order.updateOne({ _id: orderId }, { $set: { status: "Cancelled" } });
    const cancelledUpdate = await request(`/api/v1/sellers/me/orders/${orderId}/status`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: "Processing" }),
    });
    assert.equal(cancelledUpdate.status, 409, "cancelled parent orders must stop seller fulfillment");

    const unauthorized = await request(`/api/v1/sellers/me/orders/${new mongoose.Types.ObjectId()}/status`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: "Confirmed" }),
    });
    assert.equal(unauthorized.status, 404);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      if (orderId) await Order.deleteOne({ _id: orderId });
      if (productIds.length) await Product.deleteMany({ _id: { $in: productIds } });
      if (sellerIds.length) await Seller.deleteMany({ _id: { $in: sellerIds } });
      await mongoose.disconnect();
    }
    if (previousSecret === undefined) delete process.env.SELLER_JWT_SECRET;
    else process.env.SELLER_JWT_SECRET = previousSecret;
  }
});
