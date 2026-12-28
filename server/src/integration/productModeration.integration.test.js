const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const productRoutes = require("../routes/productRoutes");
const adminRoutes = require("../routes/adminRoutes");

test("seller product moderation keeps pending and rejected listings private until approval", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB service");

  const previousEnv = {
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
    ADMIN_JWT_SECRET: process.env.ADMIN_JWT_SECRET,
  };
  process.env.ADMIN_PASSWORD = "KARVIO-CI-Moderation-Admin-2026!";
  process.env.ADMIN_JWT_SECRET = "karvio-ci-moderation-secret-at-least-32-bytes-long";

  const suffix = `${process.pid}-${Date.now()}`;
  const sellerId = new mongoose.Types.ObjectId();
  const pendingSlug = `moderation-pending-${suffix}`;
  const rejectedSlug = `moderation-rejected-${suffix}`;
  const placeholderSlug = `moderation-placeholder-${suffix}`;
  const malformedSlug = `moderation-malformed-${suffix}`;
  const legacySlug = `moderation-legacy-${suffix}`;
  let server;

  try {
    await mongoose.connect(uri);
    const [pending, rejected, placeholder, malformed, legacy] = await Product.create([
      {
        name: "Moderation pending product",
        slug: pendingSlug,
        category: "Testing",
        price: 100,
        stock: 5,
        image: "https://cdn.example.com/products/moderation-pending.jpg",
        active: false,
        sellerId,
        approvalStatus: "pending",
      },
      {
        name: "Moderation rejected product",
        slug: rejectedSlug,
        category: "Testing",
        price: 120,
        stock: 4,
        active: false,
        sellerId,
        approvalStatus: "pending",
      },
      {
        name: "Moderation placeholder image product",
        slug: placeholderSlug,
        category: "Testing",
        price: 130,
        stock: 2,
        image: "https://placehold.co/600x800?text=Product",
        active: false,
        sellerId,
        approvalStatus: "pending",
      },
      {
        name: "Moderation malformed image product",
        slug: malformedSlug,
        category: "Testing",
        price: 140,
        stock: 2,
        image: "javascript:alert(1)",
        active: false,
        sellerId,
        approvalStatus: "pending",
      },
      {
        name: "Moderation legacy product",
        slug: legacySlug,
        category: "Testing",
        price: 80,
        stock: 3,
        active: true,
      },
    ]);

    const app = express();
    // Give this integration test an isolated rate-limit identity so prior tests cannot exhaust admin login attempts.
    app.set("trust proxy", true);
    app.use(express.json());
    app.use("/api/v1/products", productRoutes);
    app.use("/api/v1/admin", adminRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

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

    // Pending seller listings must not leak through public catalogue or detail APIs.
    const publicBefore = await request("/api/v1/products");
    assert.equal(publicBefore.status, 200);
    assert.ok(publicBefore.body.products.some((item) => item.slug === legacySlug));
    assert.ok(!publicBefore.body.products.some((item) => item.slug === pendingSlug));
    assert.equal((await request(`/api/v1/products/${pending._id}`)).status, 404);

    // The review queue is private and only available to an authenticated admin.
    assert.equal((await request("/api/v1/products/admin/review-queue")).status, 401);
    const login = await request("/api/v1/admin/login", {
      method: "POST",
      headers: { "x-forwarded-for": `2001:db8::${Date.now().toString(16)}` },
      body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
    });
    assert.equal(login.status, 200);
    const authorization = { authorization: `Bearer ${login.body.accessToken}` };

    const queue = await request("/api/v1/products/admin/review-queue", { headers: authorization });
    assert.equal(queue.status, 200);
    assert.ok(queue.body.products.some((item) => String(item._id) === String(pending._id)));
    assert.ok(queue.body.products.some((item) => String(item._id) === String(rejected._id)));

    for (const product of [placeholder, malformed]) {
      const approvalAttempt = await request(`/api/v1/products/admin/${product._id}/review`, {
        method: "PATCH",
        headers: authorization,
        body: JSON.stringify({ decision: "approved" }),
      });
      assert.equal(approvalAttempt.status, 400);
      assert.match(approvalAttempt.body.message, /product image|placeholder/i);
      const unchanged = await Product.findById(product._id).lean();
      assert.equal(unchanged.approvalStatus, "pending");
      assert.equal(unchanged.active, false);
    }

    const directPublishAttempt = await request(`/api/v1/products/${placeholder._id}`, {
      method: "PATCH",
      headers: authorization,
      body: JSON.stringify({
        name: placeholder.name,
        category: placeholder.category,
        price: placeholder.price,
        stock: placeholder.stock,
        image: placeholder.image,
        active: true,
      }),
    });
    assert.equal(directPublishAttempt.status, 400);
    assert.match(directPublishAttempt.body.message, /placeholder/i);
    assert.equal((await Product.findById(placeholder._id).lean()).active, false);

    const approved = await request(`/api/v1/products/admin/${pending._id}/review`, {
      method: "PATCH",
      headers: authorization,
      body: JSON.stringify({ decision: "approved" }),
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.product.approvalStatus, "approved");
    assert.equal(approved.body.product.active, true);
    assert.equal((await request(`/api/v1/products/${pending._id}`)).status, 200);

    const rejectedResult = await request(`/api/v1/products/admin/${rejected._id}/review`, {
      method: "PATCH",
      headers: authorization,
      body: JSON.stringify({ decision: "rejected", note: "Missing product details" }),
    });
    assert.equal(rejectedResult.status, 200);
    assert.equal(rejectedResult.body.product.approvalStatus, "rejected");
    assert.equal(rejectedResult.body.product.active, false);
    assert.equal((await request(`/api/v1/products/${rejected._id}`)).status, 404);

    const invalidDecision = await request(`/api/v1/products/admin/${rejected._id}/review`, {
      method: "PATCH",
      headers: authorization,
      body: JSON.stringify({ decision: "published" }),
    });
    assert.equal(invalidDecision.status, 400);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      await Product.deleteMany({ slug: { $in: [pendingSlug, rejectedSlug, placeholderSlug, malformedSlug, legacySlug] } });
      await mongoose.disconnect();
    }
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
