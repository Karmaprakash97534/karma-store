const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const SellerApplication = require("../models/SellerApplication");
const Seller = require("../models/Seller");
const sellerRoutes = require("../routes/sellerRoutes");
const adminRoutes = require("../routes/adminRoutes");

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
  let rejectedApplicationId;
  let server;

  try {
    await mongoose.connect(uri);
    await Promise.all([SellerApplication.init(), Seller.init()]);

    const app = express();
    app.use(express.json());
    app.use("/api/v1/sellers", sellerRoutes);
    app.use("/api/v1/admin", adminRoutes);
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

    // 3. Rejections require a clear reason and persist it for admin follow-up.
    const rejectedSubmission = await request("/api/v1/sellers/applications", {
      method: "POST",
      body: JSON.stringify({
        businessName: "Rejected Onboarding Test Shop",
        ownerName: "KARVIO CI Rejection",
        email: `seller-rejected-${process.pid}-${Date.now()}@example.test`,
        phone: "9876543211",
        gstin: "",
        businessAddress: "Hyderabad, Telangana",
      }),
    });
    assert.equal(rejectedSubmission.status, 201);
    rejectedApplicationId = rejectedSubmission.body.applicationId;
    const rejectionPath = `/api/v1/sellers/applications/${rejectedApplicationId}/status`;
    const missingReason = await request(rejectionPath, {
      method: "PATCH", headers: adminAuthorization,
      body: JSON.stringify({ status: "rejected" }),
    });
    assert.equal(missingReason.status, 400);
    const rejected = await request(rejectionPath, {
      method: "PATCH", headers: adminAuthorization,
      body: JSON.stringify({ status: "rejected", rejectionReason: "Please provide a valid business registration detail." }),
    });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.body.application.status, "rejected");
    assert.equal(rejected.body.application.rejectionReason, "Please provide a valid business registration detail.");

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
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState === 1) {
      if (applicationId) {
        await Seller.deleteOne({ applicationId });
        await SellerApplication.deleteOne({ _id: applicationId });
      }
      if (rejectedApplicationId) await SellerApplication.deleteOne({ _id: rejectedApplicationId });
      await mongoose.disconnect();
    }
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
