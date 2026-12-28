const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const adminRoutes = require("../routes/adminRoutes");
const { createRateLimitKey, clearRateLimit } = require("../utils/sellerRateLimit");

test("admin login rate limit is shared in MongoDB, returns Retry-After, and clears on success", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB service");

  const previousPassword = process.env.ADMIN_PASSWORD;
  const previousSecret = process.env.ADMIN_JWT_SECRET;
  process.env.ADMIN_PASSWORD = "karvio-test-admin-password";
  process.env.ADMIN_JWT_SECRET = "karvio-ci-admin-secret-at-least-32-bytes-long";

  await mongoose.connect(uri);
  const collection = mongoose.connection.collection("seller_rate_limits");
  const app = express();
  app.use(express.json());
  app.use("/api/v1/admin", adminRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  const ip = "::ffff:127.0.0.1";
  const key = createRateLimitKey("admin-login", ip);
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function login(password) {
    const response = await fetch(baseUrl + "/api/v1/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    });
    return { status: response.status, headers: response.headers, body: await response.json() };
  }

  try {
    await clearRateLimit({ collection, key });

    assert.equal((await login("wrong-password")).status, 401);
    assert.equal((await login("wrong-password")).status, 401);
    const successful = await login("karvio-test-admin-password");
    assert.equal(successful.status, 200);
    assert.equal(typeof successful.body.accessToken, "string");

    const attempts = await Promise.all(Array.from({ length: 6 }, () => login("wrong-password")));
    assert.equal(attempts.filter((result) => result.status === 401).length, 5);
    const blocked = attempts.find((result) => result.status === 429);
    assert.ok(blocked, "sixth failed attempt should be rate limited");
    assert.ok(Number(blocked.headers.get("retry-after")) > 0, "rate limited response should include Retry-After");
  } finally {
    await clearRateLimit({ collection, key });
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (previousPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previousPassword;
    if (previousSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = previousSecret;
  }
});
