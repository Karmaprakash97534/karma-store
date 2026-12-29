const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const customerRoutes = require("../routes/customerRoutes");
const { hashPassword } = require("../utils/customerAuth");
const { createRateLimitKey } = require("../utils/sellerRateLimit");

test("successful login cannot reset the shared IP login rate limit", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB replica-set service");

  const previousSecret = process.env.CUSTOMER_JWT_SECRET;
  process.env.CUSTOMER_JWT_SECRET = "karvio-ci-customer-secret-at-least-32-bytes-long";
  const suffix = `login-rate-limit-${process.pid}-${Date.now()}`;
  const ip = "198.51.100.219";
  const emailA = `trusted-${suffix}@example.test`;
  const emailB = `target-${suffix}@example.test`;
  const passwordA = "Trusted-Customer-Password-123!";
  const passwordB = "Target-Customer-Password-123!";
  let server;
  let customerIds = [];

  try {
    await mongoose.connect(uri);
    const [customerA, customerB] = await Customer.create([
      {
        name: "Trusted Customer",
        email: emailA,
        phone: "9876500101",
        passwordHash: await hashPassword(passwordA),
      },
      {
        name: "Target Customer",
        email: emailB,
        phone: "9876500102",
        passwordHash: await hashPassword(passwordB),
      },
    ]);
    customerIds = [customerA._id, customerB._id];

    const app = express();
    app.set("trust proxy", true);
    app.use(express.json());
    app.use("/api/v1/customers", customerRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const loginUrl = `http://127.0.0.1:${server.address().port}/api/v1/customers/login`;
    const login = (email, password) => fetch(loginUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": ip,
      },
      body: JSON.stringify({ email, password }),
    });

    // Seven failed attempts against another account leave the shared IP bucket
    // one request below its limit, while that account's own bucket is at seven.
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const response = await login(emailB, "Wrong-Password-123!");
      assert.equal(response.status, 401, `failed attempt ${attempt + 1} should be an authentication failure`);
    }

    // A valid login to a different account must clear only its own email bucket.
    const trustedLogin = await login(emailA, passwordA);
    assert.equal(trustedLogin.status, 200, "the eighth request from the IP should still be allowed");

    // The next attempt must be blocked by the still-exhausted shared IP bucket.
    // If successful login had reset the IP bucket, this would incorrectly pass.
    const passwordSprayAttempt = await login(emailB, passwordB);
    assert.equal(passwordSprayAttempt.status, 429, "successful login must not reset the shared IP rate limit");
    assert.ok(Number(passwordSprayAttempt.headers.get("retry-after")) >= 1);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      const collection = mongoose.connection.collection("customer_rate_limits");
      await collection.deleteMany({
        key: {
          $in: [
            createRateLimitKey("customer-login-ip", ip),
            createRateLimitKey("customer-login-email", emailA),
            createRateLimitKey("customer-login-email", emailB),
          ],
        },
      });
      if (customerIds.length) await Customer.deleteMany({ _id: { $in: customerIds } });
      await mongoose.disconnect();
    }
    if (previousSecret === undefined) delete process.env.CUSTOMER_JWT_SECRET;
    else process.env.CUSTOMER_JWT_SECRET = previousSecret;
  }
});
