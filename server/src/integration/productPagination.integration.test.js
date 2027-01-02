const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const productRoutes = require("../routes/productRoutes");

test("public product catalogue supports bounded pagination without breaking legacy responses", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB service");
  const suffix = String(process.pid) + "-" + Date.now();
  const slugs = [1, 2, 3].map((index) => "pagination-" + suffix + "-" + index);
  let server;
  try {
    const isolatedUri = new URL(uri);
    isolatedUri.pathname = "/karvio_pagination_" + suffix;
    await mongoose.connect(isolatedUri.toString());
    await Product.create(slugs.map((slug, index) => ({
      name: "Pagination product " + (index + 1), slug, category: "Pagination Test",
      price: 100 + index, stock: 5, active: true, approvalStatus: "approved",
    })));
    const app = express();
    app.use("/api/v1/products", productRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => { server.once("listening", resolve); server.once("error", reject); });
    const baseUrl = "http://127.0.0.1:" + server.address().port;
    async function request(query = "") {
      const response = await fetch(baseUrl + "/api/v1/products" + query);
      return { status: response.status, body: await response.json() };
    }
    const legacy = await request();
    assert.equal(legacy.status, 200);
    assert.equal(legacy.body.pagination, undefined);
    assert.ok(legacy.body.products.length >= 3);
    assert.equal(legacy.body.count, legacy.body.products.length);
    const firstPage = await request("?page=1&limit=2");
    assert.equal(firstPage.status, 200);
    assert.equal(firstPage.body.products.length, 2);
    assert.equal(firstPage.body.pagination.page, 1);
    assert.equal(firstPage.body.pagination.limit, 2);
    assert.ok(firstPage.body.pagination.total >= 3);
    assert.equal(firstPage.body.pagination.pages, Math.ceil(firstPage.body.pagination.total / 2));
    assert.equal(firstPage.body.pagination.hasNextPage, true);
    assert.equal(firstPage.body.pagination.hasPreviousPage, false);
    const secondPage = await request("?page=2&limit=2");
    assert.equal(secondPage.status, 200);
    assert.equal(secondPage.body.products.length, Math.min(2, secondPage.body.pagination.total - 2));
    assert.equal(secondPage.body.pagination.hasNextPage, false);
    assert.equal(secondPage.body.pagination.hasPreviousPage, true);
    const firstIds = firstPage.body.products.map((item) => String(item._id));
    assert.ok(!firstIds.includes(String(secondPage.body.products[0]._id)));
    for (const query of ["?page=0", "?page=abc", "?limit=0", "?limit=101", "?page=1.5", "?limit=2abc"]) {
      const invalid = await request(query);
      assert.equal(invalid.status, 400, query);
      assert.equal(invalid.body.success, false);
    }
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  }
});
