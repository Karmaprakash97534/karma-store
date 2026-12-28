const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Order = require("../models/Order");
const orderRoutes = require("../routes/orderRoutes");
const { signAdminToken } = require("../utils/adminAuth");

test("order cancellation restores inventory exactly once and blocks invalid transitions", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB replica set");
  const previousSecret = process.env.ADMIN_JWT_SECRET;
  process.env.ADMIN_JWT_SECRET = "karvio-ci-admin-secret-at-least-32-bytes-long";
  const suffix = `${process.pid}-${Date.now()}`;
  let product;
  let order;
  let deliveredProduct;
  let deliveredOrder;
  let server;

  try {
    await mongoose.connect(uri);
    await Promise.all([Product.init(), Order.init()]);
    product = await Product.create({
      name: "KARVIO Cancellation Integration Product",
      slug: `cancel-stock-${suffix}`,
      category: "Testing",
      price: 250,
      sizes: ["One Size"],
      stock: 3,
      active: true,
    });
    order = await Order.create({
      customer: {
        name: "KARVIO Test", phone: "9876543210", address: "Test address",
        city: "Hyderabad", state: "Telangana", pincode: "500001",
      },
      items: [{ productId: product._id, name: product.name, image: "", price: 250, size: "One Size", quantity: 2 }],
      subtotal: 500, shippingFee: 99, total: 599, paymentMethod: "COD", status: "Confirmed",
    });

    const app = express();
    app.use(express.json());
    app.use("/api/v1/orders", orderRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const url = `http://127.0.0.1:${server.address().port}/api/v1/orders/${order._id}/status`;
    const authorization = `Bearer ${signAdminToken()}`;
    async function updateStatus(status) {
      const response = await fetch(url, {
        method: "PATCH",
        headers: { "content-type": "application/json", authorization },
        body: JSON.stringify({ status }),
      });
      return { status: response.status, body: await response.json() };
    }

    const cancellations = await Promise.all([
      updateStatus("Cancelled"),
      updateStatus("Cancelled"),
    ]);
    assert.ok(cancellations.every((result) => result.status === 200), JSON.stringify(cancellations));
    assert.equal((await Order.findById(order._id)).status, "Cancelled");
    assert.equal((await Product.findById(product._id)).stock, 5,
      "concurrent cancellation requests must restore the reserved quantity only once");

    const reactivation = await updateStatus("Confirmed");
    assert.equal(reactivation.status, 409);
    assert.equal((await Product.findById(product._id)).stock, 5);

    deliveredProduct = await Product.create({
      name: "KARVIO Delivered Order Test Product",
      slug: `delivered-cancel-${suffix}`,
      category: "Testing",
      price: 150,
      sizes: ["One Size"],
      stock: 0,
      active: true,
    });
    deliveredOrder = await Order.create({
      customer: {
        name: "KARVIO Test", phone: "9876543210", address: "Test address",
        city: "Hyderabad", state: "Telangana", pincode: "500001",
      },
      items: [{ productId: deliveredProduct._id, name: deliveredProduct.name, image: "", price: 150, size: "One Size", quantity: 1 }],
      subtotal: 150, shippingFee: 99, total: 249, paymentMethod: "COD", status: "Delivered",
    });
    const deliveredUrl = `http://127.0.0.1:${server.address().port}/api/v1/orders/${deliveredOrder._id}/status`;
    const deliveredResponse = await fetch(deliveredUrl, {
      method: "PATCH",
      headers: { "content-type": "application/json", authorization },
      body: JSON.stringify({ status: "Cancelled" }),
    });
    assert.equal(deliveredResponse.status, 409);
    assert.equal((await Product.findById(deliveredProduct._id)).stock, 0,
      "a delivered order must not restore stock when cancellation is rejected");
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      if (order) await Order.deleteOne({ _id: order._id });
      if (product) await Product.deleteOne({ _id: product._id });
      if (deliveredOrder) await Order.deleteOne({ _id: deliveredOrder._id });
      if (deliveredProduct) await Product.deleteOne({ _id: deliveredProduct._id });
      await mongoose.disconnect();
    }
    if (previousSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = previousSecret;
  }
});
