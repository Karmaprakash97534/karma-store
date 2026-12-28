const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Order = require("../models/Order");
const orderRoutes = require("../routes/orderRoutes");

test("order checkout reserves stock atomically and replays duplicate requests safely", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB replica set");

  const suffix = `${process.pid}-${Date.now()}`;
  const slug = `checkout-idempotency-${suffix}`;
  let product;
  let server;

  try {
    await mongoose.connect(uri);
    await Promise.all([Product.init(), Order.init()]);

    product = await Product.create({
      name: "KARVIO Checkout Test Product",
      slug,
      category: "Testing",
      price: 499,
      sizes: ["M", "L"],
      stock: 5,
      active: true,
    });

    const app = express();
    app.use(express.json());
    app.use("/api/v1/orders", orderRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const payload = {
      customerName: "KARVIO Test",
      phone: "9876543210",
      shippingAddress: "Test address",
      city: "Hyderabad",
      state: "Telangana",
      pincode: "500001",
      items: [{ productId: String(product._id), quantity: 2, size: "M" }],
    };
    const key = `karvio-test-key-${suffix}`;

    async function place(body, requestKey = key) {
      const response = await fetch(`${baseUrl}/api/v1/orders`, {
        method: "POST",
        headers: { "content-type": "application/json", "Idempotency-Key": requestKey },
        body: JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    }

    const [first, simultaneousRetry] = await Promise.all([
      place(payload),
      place(payload),
    ]);
    assert.ok([200, 201].includes(first.status));
    assert.ok([200, 201].includes(simultaneousRetry.status));
    assert.equal(first.body.success, true);
    assert.equal(simultaneousRetry.body.success, true);
    assert.equal(String(first.body.order.id), String(simultaneousRetry.body.order.id));

    const replay = await place(payload);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.replayed, true);
    assert.equal(String(replay.body.order.id), String(first.body.order.id));

    const changedPayload = { ...payload, items: [{ ...payload.items[0], quantity: 3 }] };
    const conflict = await place(changedPayload);
    assert.equal(conflict.status, 409);

    const refreshedProduct = await Product.findById(product._id).lean();
    assert.equal(refreshedProduct.stock, 3, "simultaneous and repeated requests must reserve stock only once");
    assert.equal(await Order.countDocuments({ idempotencyKey: key }), 1);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      if (product) {
        await Order.deleteMany({ "items.productId": product._id });
        await Product.deleteOne({ _id: product._id });
      }
      await mongoose.disconnect();
    }
  }
});
