const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const productRoutes = require("../routes/productRoutes");

test("public brand directory groups approved listings and hides unapproved brands", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB service");

  const suffix = `${process.pid}-${Date.now()}`;
  const slugs = [
    `brand-directory-one-${suffix}`,
    `brand-directory-two-${suffix}`,
    `brand-directory-hidden-${suffix}`,
  ];
  let server;

  try {
    await mongoose.connect(uri);
    await Product.create([
      {
        name: "Brand directory approved product one",
        slug: slugs[0],
        category: "Fashion",
        brand: "  Acme India  ",
        price: 100,
        stock: 3,
        active: true,
        approvalStatus: "approved",
      },
      {
        name: "Brand directory approved product two",
        slug: slugs[1],
        category: "Electronics",
        brand: "ACME INDIA",
        price: 200,
        stock: 2,
        active: true,
        approvalStatus: "approved",
      },
      {
        name: "Brand directory hidden product",
        slug: slugs[2],
        category: "Beauty",
        brand: "Hidden Brand",
        price: 150,
        stock: 1,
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

    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/v1/products/brands`
    );
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    const brand = body.brands.find((item) => item.slug === "acme-india");
    assert.ok(brand);
    assert.equal(brand.productCount, 2);
    assert.deepEqual(brand.categories, ["Electronics", "Fashion"]);
    assert.equal(brand.verificationStatus, "unverified");
    assert.ok(!body.brands.some((item) => item.slug === "hidden-brand"));
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      await Product.deleteMany({ slug: { $in: slugs } });
      await mongoose.disconnect();
    }
  }
});
