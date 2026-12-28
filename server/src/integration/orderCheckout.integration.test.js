const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Order = require("../models/Order");
const checkoutRoutes = require("../routes/orderRoutes");

test("checkout atomically decrements stock and prevents overselling", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI replica-set MongoDB service");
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
  const payload = {
    customerName: "KARVIO Test Customer",
    phone: "9876543210",
    shippingAddress: "Test Street",
    city: "Hyderabad",
    state: "Telangana",
    pincode: "500001",
    items: [{ productId: String(product._id), quantity: 1, size: "M" }],
  };

  async function placeOrder() {
    const response = await fetch(baseUrl + "/api/v1/orders/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    return { status: response.status, body: await response.json() };
  }

  try {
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
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await Product.deleteOne({ _id: product._id });
    await Order.deleteMany({ "items.productId": product._id });
    await mongoose.disconnect();
  }
});
