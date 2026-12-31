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
  const legacySlug = `moderation-legacy-${suffix}`;
  const searchableSlug = `moderation-wireless-${suffix}`;
  let server;

  try {
    await mongoose.connect(uri);
    const [pending, rejected, legacy, searchable] = await Product.create([
      {
        name: "Moderation pending product",
        slug: pendingSlug,
        category: "Testing",
        price: 100,
        stock: 5,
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
        name: "Moderation legacy product",
        slug: legacySlug,
        category: "Testing",
        price: 80,
        stock: 3,
        active: true,
      },
      {
        name: "Wireless moderation search product",
        slug: searchableSlug,
        category: "Testing",
        price: 90,
        stock: 3,
        active: true,
        approvalStatus: "approved",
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

    const suggestionsBeforeArchive = await request("/api/v1/products/suggestions?q=wireless&limit=8");
    assert.equal(suggestionsBeforeArchive.status, 200);
    assert.ok(suggestionsBeforeArchive.body.suggestions.includes("Wireless moderation search product"));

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

    const archived = await request(`/api/v1/products/${searchable._id}`, { method: "DELETE", headers: authorization });
    assert.equal(archived.status, 200);
    const suggestionsAfterArchive = await request("/api/v1/products/suggestions?q=wireless&limit=8");
    assert.equal(suggestionsAfterArchive.status, 200);
    assert.ok(!suggestionsAfterArchive.body.suggestions.includes("Wireless moderation search product"));

    const invalidDecision = await request(`/api/v1/products/admin/${rejected._id}/review`, {
      method: "PATCH",
      headers: authorization,
      body: JSON.stringify({ decision: "published" }),
    });
    assert.equal(invalidDecision.status, 400);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      await Product.deleteMany({ slug: { $in: [pendingSlug, rejectedSlug, legacySlug, searchableSlug] } });
      await mongoose.disconnect();
    }
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
