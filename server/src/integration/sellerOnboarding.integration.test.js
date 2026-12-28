const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const SellerApplication = require("../models/SellerApplication");
const Seller = require("../models/Seller");
const Product = require("../models/Product");
const sellerRoutes = require("../routes/sellerRoutes");
const adminRoutes = require("../routes/adminRoutes");
const productRoutes = require("../routes/productRoutes");

test("seller onboarding works from public application through admin approval, activation, and login", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB service");

  const previousEnv = {
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
    ADMIN_JWT_SECRET: process.env.ADMIN_JWT_SECRET,
    SELLER_JWT_SECRET: process.env.SELLER_JWT_SECRET,
  };
  process.env.ADMIN_PASSWORD = "KARVIO-CI-Admin-Password-2026!";
  process.env.ADMIN_JWT_SECRET = "karvio-ci-admin-secret-at-least-32-bytes-long";
  process.env.SELLER_JWT_SECRET = "karvio-ci-seller-secret-at-least-32-bytes-long";

  const email = `seller-onboarding-${process.pid}-${Date.now()}@example.test`;
  let applicationId;
  let server;

  try {
    await mongoose.connect(uri);
    await Promise.all([SellerApplication.init(), Seller.init(), Product.init()]);

    const app = express();
    app.use(express.json());
    app.use("/api/v1/sellers", sellerRoutes);
    app.use("/api/v1/admin", adminRoutes);
    app.use("/api/v1/products", productRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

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

    // 1. A public applicant can submit valid details, but receives no seller credentials.
    const submitted = await request("/api/v1/sellers/applications", {
      method: "POST",
      body: JSON.stringify({
        businessName: "Onboarding Integration Shop",
        ownerName: "KARVIO CI",
        email,
        phone: "9876543210",
        gstin: "",
        businessAddress: "Hyderabad, Telangana",
      }),
    });
    assert.equal(submitted.status, 201);
    assert.equal(submitted.body.status, "pending");
    assert.ok(submitted.body.applicationId);
    assert.equal(submitted.body.activationToken, undefined);
    applicationId = submitted.body.applicationId;

    // 2. Application records are private until an admin authenticates.
    const privateWithoutAdmin = await request("/api/v1/sellers/applications");
    assert.equal(privateWithoutAdmin.status, 401);

    const adminLogin = await request("/api/v1/admin/login", {
      method: "POST",
      body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
    });
    assert.equal(adminLogin.status, 200);
    assert.ok(adminLogin.body.accessToken);
    const adminAuthorization = { authorization: `Bearer ${adminLogin.body.accessToken}` };

    const privateWithAdmin = await request("/api/v1/sellers/applications", {
      headers: adminAuthorization,
    });
    assert.equal(privateWithAdmin.status, 200);
    assert.ok(privateWithAdmin.body.applications.some((item) => item._id === applicationId));

    // 3. Admin approval creates a pending seller and returns a one-time token.
    const approvalPath = `/api/v1/sellers/applications/${applicationId}/status`;
    const approvalResponses = await Promise.all([
      request(approvalPath, {
        method: "PATCH",
        headers: adminAuthorization,
        body: JSON.stringify({ status: "approved" }),
      }),
      request(approvalPath, {
        method: "PATCH",
        headers: adminAuthorization,
        body: JSON.stringify({ status: "approved" }),
      }),
    ]);
    assert.ok(approvalResponses.every((response) => response.status === 200));
    assert.ok(approvalResponses.every((response) => response.body.application.status === "approved"));
    const tokenResponses = approvalResponses.filter((response) => response.body.activationToken);
    assert.equal(tokenResponses.length, 1, "concurrent approvals must issue exactly one activation token");
    const approved = tokenResponses[0];
    assert.match(approved.body.activationToken, /^[a-f0-9]{64}$/);
    assert.ok(approved.body.activationExpiresAt);

    const pendingSeller = await Seller.findOne({ email }).select("+activationTokenHash +passwordHash");
    assert.ok(pendingSeller);
    assert.equal(pendingSeller.status, "pending_activation");
    assert.notEqual(pendingSeller.activationTokenHash, approved.body.activationToken);
    assert.equal(pendingSeller.passwordHash, null);

    // 4. The approved seller consumes the activation token and creates a password.
    const sellerPassword = "KARVIO-Seller-Password-2026!";
    const activated = await request("/api/v1/sellers/activate", {
      method: "POST",
      body: JSON.stringify({ token: approved.body.activationToken, password: sellerPassword }),
    });
    assert.equal(activated.status, 200);

    const activatedSeller = await Seller.findOne({ email }).select("+activationTokenHash +passwordHash");
    assert.equal(activatedSeller.status, "active");
    assert.equal(activatedSeller.activationTokenHash, null);
    assert.equal(activatedSeller.activationExpiresAt, null);
    assert.ok(activatedSeller.passwordHash);

    // The same one-time token cannot activate the account a second time.
    const replay = await request("/api/v1/sellers/activate", {
      method: "POST",
      body: JSON.stringify({ token: approved.body.activationToken, password: "Another-KARVIO-Password-2026!" }),
    });
    assert.equal(replay.status, 400);

    // 5. The newly activated seller can log in and access the authenticated profile.
    const sellerLogin = await request("/api/v1/sellers/login", {
      method: "POST",
      body: JSON.stringify({ email, password: sellerPassword }),
    });
    assert.equal(sellerLogin.status, 200);
    assert.ok(sellerLogin.body.accessToken);
    assert.equal(sellerLogin.body.seller.email, email);
    assert.equal(sellerLogin.body.seller.businessName, "Onboarding Integration Shop");

    const profile = await request("/api/v1/sellers/me", {
      headers: { authorization: `Bearer ${sellerLogin.body.accessToken}` },
    });
    assert.equal(profile.status, 200);
    assert.equal(profile.body.seller.email, email);
    assert.equal(profile.body.seller.status, "active");

    // 6. Seller listings remain private until admin approval and cannot escape ownership.
    const listingPayload = {
      name: "Seller Moderation Test Item",
      category: "Testing",
      description: "Integration test listing",
      price: 499,
      stock: 7,
      sizes: ["M", "L"],
      image: "https://example.test/karvio-test-item.jpg",
      active: true,
    };
    const submittedListing = await request("/api/v1/sellers/me/products", {
      method: "POST",
      headers: { authorization: `Bearer ${sellerLogin.body.accessToken}` },
      body: JSON.stringify(listingPayload),
    });
    assert.equal(submittedListing.status, 201);
    assert.equal(submittedListing.body.product.active, false, "seller cannot publish without admin approval");
    const listingId = submittedListing.body.product._id;

    const sellerInventory = await request("/api/v1/sellers/me/products", {
      headers: { authorization: `Bearer ${sellerLogin.body.accessToken}` },
    });
    assert.equal(sellerInventory.status, 200);
    assert.ok(sellerInventory.body.products.some((item) => item._id === listingId));

    const publicCatalogue = await request("/api/v1/products");
    assert.equal(publicCatalogue.status, 200);
    assert.ok(!publicCatalogue.body.products.some((item) => item._id === listingId), "pending seller listings must not appear publicly");

    const attemptedPublish = await request(`/api/v1/sellers/me/products/${listingId}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${sellerLogin.body.accessToken}` },
      body: JSON.stringify({ ...listingPayload, name: "Seller Moderation Updated Item", active: true }),
    });
    assert.equal(attemptedPublish.status, 200);
    assert.equal(attemptedPublish.body.product.active, false, "seller edits must return listing to moderation");

    const unrelatedProduct = await Product.create({
      name: "Unowned Seller Test Product",
      slug: `unowned-seller-test-${process.pid}-${Date.now()}`,
      category: "Testing",
      price: 100,
      stock: 1,
      sizes: ["One Size"],
      active: true,
    });
    const crossSellerEdit = await request(`/api/v1/sellers/me/products/${unrelatedProduct._id}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${sellerLogin.body.accessToken}` },
      body: JSON.stringify({ ...listingPayload, name: "Unauthorized Edit Attempt" }),
    });
    assert.equal(crossSellerEdit.status, 404, "seller must not edit another seller's or platform-owned product");
    await Product.deleteOne({ _id: unrelatedProduct._id });
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState === 1) {
      if (applicationId) {
        const seller = await Seller.findOne({ applicationId }).select("_id");
        if (seller) await Product.deleteMany({ sellerId: seller._id });
        await Seller.deleteOne({ applicationId });
        await SellerApplication.deleteOne({ _id: applicationId });
      }
      await mongoose.disconnect();
    }
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
