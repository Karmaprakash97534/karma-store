const test = require("node:test");
const assert = require("node:assert/strict");
const { createRateLimiter } = require("./sharedRateLimiter");

function createCollection() {
  const records = new Map();
  return {
    records,
    async createIndex() { return "created"; },
    async findOneAndUpdate(filter, update) {
      const previous = records.get(filter._id) || { _id: filter._id, count: 0 };
      const next = { ...previous, count: previous.count + update.$inc.count };
      if (!records.has(filter._id)) Object.assign(next, update.$setOnInsert);
      records.set(filter._id, next);
      return next;
    },
  };
}

function responseRecorder() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test("separate limiter instances share the same MongoDB counter", async () => {
  const collection = createCollection();
  const options = { scope: "seller-login-test", limit: 2, windowMs: 60_000, collectionProvider: () => collection, now: () => 120_000 };
  const first = createRateLimiter(options);
  const second = createRateLimiter(options);
  for (const limiter of [first, second]) {
    const res = responseRecorder();
    let continued = false;
    await limiter({ ip: "203.0.113.10" }, res, () => { continued = true; });
    assert.equal(continued, true);
  }
  const blocked = responseRecorder();
  let continued = false;
  await second({ ip: "203.0.113.10" }, blocked, () => { continued = true; });
  assert.equal(continued, false);
  assert.equal(blocked.statusCode, 429);
});

test("different client IPs receive separate counters", async () => {
  const collection = createCollection();
  const limiter = createRateLimiter({ scope: "activation-test", limit: 1, windowMs: 60_000, collectionProvider: () => collection, now: () => 120_000 });
  for (const ip of ["203.0.113.11", "203.0.113.12"]) {
    const res = responseRecorder();
    let continued = false;
    await limiter({ ip }, res, () => { continued = true; });
    assert.equal(continued, true);
  }
});

test("database failure fails closed with service unavailable", async () => {
  const limiter = createRateLimiter({ scope: "failure-test", limit: 1, windowMs: 60_000, collectionProvider: () => null });
  const res = responseRecorder();
  let continued = false;
  await limiter({ ip: "203.0.113.13" }, res, () => { continued = true; });
  assert.equal(continued, false);
  assert.equal(res.statusCode, 503);
});
