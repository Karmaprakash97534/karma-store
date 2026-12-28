const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const BrandRegistry = require("../models/BrandRegistry");
const BrandVerificationAudit = require("../models/BrandVerificationAudit");
const productRoutes = require("../routes/productRoutes");
const { signAdminToken } = require("../utils/adminAuth");

test("admin can verify catalogue brands with evidence and immutable audit history", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB service");
  const previousSecret = process.env.ADMIN_JWT_SECRET;
  process.env.ADMIN_JWT_SECRET = "karvio-ci-admin-secret-at-least-32-bytes-long";
  const suffix = `${process.pid}-${Date.now()}`;
  const slug = `brand-verification-${suffix}`;
  const productSlug = `brand-verification-product-${suffix}`;
  let server;
  let registryId;
  try {
    await mongoose.connect(uri);
    await Product.create({
      name: "Brand verification test product",
      slug: productSlug,
      category: "Fashion",
      brand: "Verification Demo Brand",
      price: 499,
      stock: 5,
      active: true,
      approvalStatus: "approved",
    });
    const app = express();
    app.use(express.json());
    app.use("/api/v1/products", productRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const base = `http://127.0.0.1:${server.address().port}/api/v1/products`;
    const token = signAdminToken();
    const adminHeaders = { authorization: `Bearer ${token}`, "content-type": "application/json" };

    const unauthorized = await fetch(base + "/admin/brands");
    assert.equal(unauthorized.status, 401);

    const listing = await fetch(base + "/admin/brands", { headers: adminHeaders });
    const listingBody = await listing.json();
    assert.equal(listing.status, 200);
    const brand = listingBody.brands.find((item) => item.name === "Verification Demo Brand");
    assert.ok(brand);
    assert.equal(brand.verificationStatus, "unverified");

    const missingEvidence = await fetch(base + `/admin/brands/${brand.slug}/verification`, {
      method: "PATCH", headers: adminHeaders, body: JSON.stringify({ status: "verified" }),
    });
    assert.equal(missingEvidence.status, 400);

    const verified = await fetch(base + `/admin/brands/${brand.slug}/verification`, {
      method: "PATCH", headers: adminHeaders,
      body: JSON.stringify({ status: "verified", evidenceUrl: "https://example.com/brand-proof", note: "Reviewed submitted ownership evidence." }),
    });
    const verifiedBody = await verified.json();
    assert.equal(verified.status, 200);
    assert.equal(verifiedBody.brand.verificationStatus, "verified");

    const publicDirectory = await fetch(base + "/brands");
    const publicBody = await publicDirectory.json();
    assert.equal(publicBody.brands.find((item) => item.slug === brand.slug).verificationStatus, "verified");

    const rejectedWithoutNote = await fetch(base + `/admin/brands/${brand.slug}/verification`, {
      method: "PATCH", headers: adminHeaders, body: JSON.stringify({ status: "rejected" }),
    });
    assert.equal(rejectedWithoutNote.status, 400);

    const rejected = await fetch(base + `/admin/brands/${brand.slug}/verification`, {
      method: "PATCH", headers: adminHeaders,
      body: JSON.stringify({ status: "rejected", note: "Evidence did not establish brand ownership." }),
    });
    assert.equal(rejected.status, 200);
    assert.equal((await rejected.json()).brand.verificationStatus, "rejected");

    const auditResponse = await fetch(base + `/admin/brands/${brand.slug}/audit`, { headers: adminHeaders });
    const auditBody = await auditResponse.json();
    assert.equal(auditResponse.status, 200);
    assert.equal(auditBody.count, 2);
    assert.equal(auditBody.audit[0].newStatus, "rejected");
    assert.equal(auditBody.audit[1].newStatus, "verified");
    registryId = (await BrandRegistry.findOne({ normalizedName: "verification demo brand" }).lean())?._id;
    assert.ok(registryId);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      const savedRegistry = await BrandRegistry.findOne({ normalizedName: "verification demo brand" }).select("_id").lean();
      if (savedRegistry) await BrandVerificationAudit.deleteMany({ brandRegistryId: savedRegistry._id });
      await BrandRegistry.deleteMany({ normalizedName: "verification demo brand" });
      await Product.deleteMany({ slug: productSlug });
      await mongoose.disconnect();
    }
    if (previousSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = previousSecret;
  }
});
