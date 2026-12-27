const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const { createMongoRateLimiter, DEFAULT_WINDOW_MS } = require("./mongoRateLimit");

test("Mongo rate limiter creates indexes once and atomically increments a hashed scope key", async () => {
  let initCalls = 0;
  let captured;
  const model = {
    async init() { initCalls += 1; },
    async findOneAndUpdate(filter, update, options) {
      captured = { filter, update, options };
      return { count: 1 };
    },
  };
  const limiter = createMongoRateLimiter({ model, clock: () => 1_800_000_000_000 });

  assert.equal(await limiter({ scope: "seller-login", ip: "203.0.113.8", limit: 10 }), true);
  assert.equal(await limiter({ scope: "seller-login", ip: "203.0.113.8", limit: 10 }), true);
  assert.equal(initCalls, 1);
  assert.deepEqual(captured.filter, {
    key: crypto.createHash("sha256").update("seller-login:203.0.113.8").digest("hex"),
  });
  assert.equal(captured.options.upsert, true);
  assert.equal(captured.options.new, true);
  assert.equal(Array.isArray(captured.update), true);
  assert.equal(captured.update[0].$set.count.$cond[1], 1);
  assert.equal(captured.update[0].$set.count.$cond[2].$add[1], 1);
  assert.equal(captured.update[0].$set.expiresAt.$cond[1].getTime(), 1_800_000_000_000 + DEFAULT_WINDOW_MS);
});

test("Mongo rate limiter denies requests after the configured threshold", async () => {
  const model = {
    async init() {},
    async findOneAndUpdate() { return { count: 6 }; },
  };
  const limiter = createMongoRateLimiter({ model });
  assert.equal(await limiter({ scope: "seller-activation", ip: "198.51.100.4", limit: 5 }), false);
});

test("Mongo rate limiter rejects invalid limits before querying", async () => {
  let queried = false;
  const model = {
    async init() {},
    async findOneAndUpdate() { queried = true; return { count: 1 }; },
  };
  const limiter = createMongoRateLimiter({ model });
  await assert.rejects(
    limiter({ scope: "seller-login", ip: "127.0.0.1", limit: 0 }),
    /Valid scope, IP, limit, and window are required/
  );
  assert.equal(queried, false);
});

test("Mongo rate limiter retries a concurrent unique-key upsert as an update", async () => {
  let calls = 0;
  const model = {
    async init() {},
    async findOneAndUpdate(filter, update, options) {
      calls += 1;
      if (calls === 1) {
        const error = new Error("duplicate key");
        error.code = 11000;
        throw error;
      }
      assert.equal(options.upsert, false);
      return { count: 2 };
    },
  };
  const limiter = createMongoRateLimiter({ model });
  assert.equal(await limiter({ scope: "seller-login", ip: "203.0.113.9", limit: 10 }), true);
  assert.equal(calls, 2);
});

test("Mongo rate limiter retries index initialization after a transient failure", async () => {
  let initCalls = 0;
  const model = {
    async init() {
      initCalls += 1;
      if (initCalls === 1) throw new Error("temporary database outage");
    },
    async findOneAndUpdate() { return { count: 1 }; },
  };
  const limiter = createMongoRateLimiter({ model });
  await assert.rejects(
    limiter({ scope: "seller-login", ip: "127.0.0.1", limit: 10 }),
    /temporary database outage/
  );
  assert.equal(await limiter({ scope: "seller-login", ip: "127.0.0.1", limit: 10 }), true);
  assert.equal(initCalls, 2);
});
