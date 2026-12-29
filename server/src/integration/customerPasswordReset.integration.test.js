const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const customerRoutes = require("../routes/customerRoutes");
const { hashPassword, signAccessToken } = require("../utils/customerAuth");
const { createRateLimitKey } = require("../utils/sellerRateLimit");
const { createPasswordResetToken } = require("../utils/customerPasswordReset");

test("customer password recovery is non-enumerating, single-use, expires, and revokes sessions", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB replica-set service");

  const previous = {
    secret: process.env.CUSTOMER_JWT_SECRET,
    resetUrl: process.env.CUSTOMER_RESET_URL,
    resendKey: process.env.RESEND_API_KEY,
    resetFrom: process.env.CUSTOMER_RESET_FROM,
    fetch: global.fetch,
  };
  process.env.CUSTOMER_JWT_SECRET = "karvio-ci-customer-secret-at-least-32-bytes-long";
  process.env.CUSTOMER_RESET_URL = "https://shop.example.test/reset-password";
  process.env.RESEND_API_KEY = "test-resend-key";
  process.env.CUSTOMER_RESET_FROM = "KARVIO Test <security@example.test>";
  const suffix = `password-reset-${process.pid}-${Date.now()}`;
  const email = `${suffix}@example.test`;
  const password = "Original-Customer-Password-123!";
  const nextPassword = "Updated-Customer-Password-456!";
  const ip = "198.51.100.208";
  let customer;
  let server;
  let sentEmail;
  global.fetch = async (url, options) => {
    if (String(url) === "https://api.resend.com/emails") {
      sentEmail = JSON.parse(options.body);
      return { ok: true, status: 200 };
    }
    return previous.fetch(url, options);
  };

  try {
    await mongoose.connect(uri);
    customer = await Customer.create({
      name: "Password Recovery Customer",
      email,
      phone: "9876543298",
      passwordHash: await hashPassword(password),
    });
    await Customer.init();

    const app = express();
    app.set("trust proxy", true);
    app.use(express.json());
    app.use("/api/v1/customers", customerRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const base = `http://127.0.0.1:${server.address().port}/api/v1/customers`;
    const request = (path, body) => fetch(base + path, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify(body),
    });

    const oldToken = signAccessToken(customer._id, customer.sessionVersion ?? 0);
    const unknown = await request("/forgot-password", { email: `unknown-${suffix}@example.test` });
    const known = await request("/forgot-password", { email: email.toUpperCase() });
    assert.equal(unknown.status, 202);
    assert.equal(known.status, 202);
    assert.deepEqual(await unknown.json(), await known.json(), "known and unknown accounts must receive identical public responses");
    assert.ok(sentEmail, "a configured email provider should receive a reset message");
    assert.equal(sentEmail.to[0], email);
    assert.equal(sentEmail.text.includes(password), false);
    const resetUrlMatch = sentEmail.text.match(/https:\/\/\S+/);
    assert.ok(resetUrlMatch, "email must contain an HTTPS reset link");
    const resetToken = new URL(resetUrlMatch[0]).searchParams.get("token");
    assert.ok(resetToken);
    assert.notEqual(resetToken, (await Customer.findById(customer._id).select("+passwordResetTokenHash")).passwordResetTokenHash,
      "only a hash of the reset token may be persisted");
    assert.equal((await Customer.findById(customer._id).select("+passwordResetTokenHash")).passwordResetTokenHash.length, 64);

    const reset = await request("/reset-password", { token: resetToken, password: nextPassword });
    assert.equal(reset.status, 200);
    assert.equal((await reset.json()).success, true);

    const replay = await request("/reset-password", { token: resetToken, password: "Another-Password-789!" });
    assert.equal(replay.status, 400, "a reset token must be single-use");

    const oldSession = await fetch(base + "/me", { headers: { authorization: `Bearer ${oldToken}` } });
    assert.equal(oldSession.status, 401, "password reset must revoke every previously issued access token");

    const login = await request("/login", { email, password: nextPassword });
    assert.equal(login.status, 200, "the new password must work after reset");

    const expired = createPasswordResetToken();
    await Customer.updateOne(
      { _id: customer._id },
      { $set: { passwordResetTokenHash: expired.tokenHash, passwordResetExpiresAt: new Date(Date.now() - 1000) } }
    );
    const expiredReset = await request("/reset-password", { token: expired.token, password: "Expired-Password-123!" });
    assert.equal(expiredReset.status, 400, "expired reset tokens must be rejected");

    const weakPassword = await request("/reset-password", { token: expired.token, password: "short" });
    assert.equal(weakPassword.status, 400, "password policy must be enforced");
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      const collection = mongoose.connection.collection("customer_rate_limits");
      await collection.deleteMany({
        key: { $in: [
          createRateLimitKey("customer-reset-ip", ip),
          createRateLimitKey("customer-reset-email", email),
          createRateLimitKey("customer-reset-complete-ip", ip),
          createRateLimitKey("customer-login-ip", ip),
          createRateLimitKey("customer-login-email", email),
        ] },
      });
      if (customer) await Customer.deleteOne({ _id: customer._id });
      await mongoose.disconnect();
    }
    global.fetch = previous.fetch;
    if (previous.secret === undefined) delete process.env.CUSTOMER_JWT_SECRET;
    else process.env.CUSTOMER_JWT_SECRET = previous.secret;
    if (previous.resetUrl === undefined) delete process.env.CUSTOMER_RESET_URL;
    else process.env.CUSTOMER_RESET_URL = previous.resetUrl;
    if (previous.resendKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previous.resendKey;
    if (previous.resetFrom === undefined) delete process.env.CUSTOMER_RESET_FROM;
    else process.env.CUSTOMER_RESET_FROM = previous.resetFrom;
  }
});
