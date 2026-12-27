const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { createRateLimitKey, consumeRateLimit, clearRateLimit } = require("./sellerRateLimit");

test("seller rate limits are shared across collection handles and expire after the window", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB service");
  await mongoose.connect(uri);

  const name = "seller_rate_limits";
  const firstCollection = mongoose.connection.collection(name);
  const secondCollection = mongoose.connection.collection(name);
  const key = createRateLimitKey("seller-login-test", `integration-${process.pid}-${Date.now()}`);
  const now = new Date("2026-12-27T12:00:00.000Z");
  const windowMs = 15 * 60 * 1000;

  t.after(async () => {
    await firstCollection.deleteOne({ key });
    await mongoose.disconnect();
  });

  const attempts = await Promise.all(Array.from({ length: 12 }, (_, index) =>
    consumeRateLimit({
      collection: index % 2 ? firstCollection : secondCollection,
      key,
      limit: 5,
      windowMs,
      now,
    })
  ));
  assert.equal(attempts.filter((attempt) => attempt.allowed).length, 5);
  assert.equal(attempts.filter((attempt) => !attempt.allowed).length, 7);

  const blocked = await consumeRateLimit({
    collection: secondCollection,
    key,
    limit: 5,
    windowMs,
    now: new Date(now.getTime() + 1000),
  });
  assert.equal(blocked.allowed, false);

  const afterWindow = await consumeRateLimit({
    collection: secondCollection,
    key,
    limit: 5,
    windowMs,
    now: new Date(now.getTime() + windowMs + 1),
  });
  assert.equal(afterWindow.allowed, true);
  assert.equal(afterWindow.count, 1);
  await clearRateLimit({ collection: firstCollection, key });
});
