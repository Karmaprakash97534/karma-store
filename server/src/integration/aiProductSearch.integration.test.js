const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const productRoutes = require("../routes/productRoutes");

test("public product search returns only active approved catalogue fields with a bounded limit", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB service");

  const suffix = `${process.pid}-${Date.now()}`;
  const slugs = [
    `ai-search-one-${suffix}`,
    `ai-search-two-${suffix}`,
    `ai-search-hidden-${suffix}`,
  ];
  let server;

  try {
    await mongoose.connect(uri);
    await Product.create([
      {
        name: "AI Discovery Cotton Shirt",
        slug: slugs[0],
        category: "Fashion",
        brand: "KARVIO Test Brand",
        description: "A breathable everyday shirt",
        price: 799,
        stock: 4,
        active: true,
        approvalStatus: "approved",
      },
      {
        name: "AI Discovery Linen Shirt",
        slug: slugs[1],
        category: "Fashion",
        brand: "KARVIO Test Brand",
        description: "A light summer shirt",
        price: 999,
        stock: 0,
        active: true,
        approvalStatus: "approved",
      },
      {
        name: "AI Discovery Hidden Shirt",
        slug: slugs[2],
        category: "Fashion",
        brand: "KARVIO Test Brand",
        price: 599,
        stock: 2,
        active: false,
        approvalStatus: "pending",
        sellerId: new mongoose.Types.ObjectId(),
      },
    ]);

    const app = express();
    app.use("/api/v1/products", productRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/products/search`;
    const response = await fetch(`${baseUrl}?q=AI%20Discovery&limit=1`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.count, 1);
    assert.equal(body.products.length, 1);
    assert.match(body.products[0].name, /AI Discovery/);
    assert.equal(body.products[0].sellerId, undefined);
    assert.equal(body.products[0].approvalStatus, undefined);

    const shortQuery = await fetch(`${baseUrl}?q=a`);
    assert.deepEqual((await shortQuery.json()).products, []);

    const longQuery = await fetch(`${baseUrl}?q=${"a".repeat(81)}`);
    assert.equal(longQuery.status, 400);

    // Regex metacharacters are treated literally, not as a match-all expression.
    const injectionLikeQuery = await fetch(`${baseUrl}?q=%2A.%2A`);
    assert.equal((await injectionLikeQuery.json()).count, 0);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      await Product.deleteMany({ slug: { $in: slugs } });
      await mongoose.disconnect();
    }
  }
});
