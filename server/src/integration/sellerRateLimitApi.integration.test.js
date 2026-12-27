const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const { createRateLimitKey, clearRateLimit } = require("../utils/sellerRateLimit");
const sellerRoutes = require("../routes/sellerRoutes");

test("seller login API enforces the shared IP limit and Retry-After header", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB service");
  await mongoose.connect(uri);

  const ip = "198.51.100.77";
  const key = createRateLimitKey("seller-login", ip);
  const collection = mongoose.connection.collection("seller_rate_limits");
  await clearRateLimit({ collection, key });

  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  app.use("/api/v1/sellers", sellerRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await clearRateLimit({ collection, key });
    await mongoose.disconnect();
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const attempts = [];
  for (let index = 0; index < 11; index += 1) {
    const response = await fetch(baseUrl + "/api/v1/sellers/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": ip,
      },
      body: JSON.stringify({ email: "missing-seller@example.test", password: "incorrect-password" }),
    });
    attempts.push(response);
  }

  assert.ok(attempts.slice(0, 10).every((response) => response.status === 401));
  assert.equal(attempts[10].status, 429);
  assert.ok(Number(attempts[10].headers.get("retry-after")) > 0);
  const payload = await attempts[10].json();
  assert.match(payload.message, /too many login attempts/i);
});
