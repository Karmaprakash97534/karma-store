"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createUpstashRateLimitKey,
  consumeUpstashRateLimit,
} = require("./upstashRateLimit");

test("creates stable hashed keys without exposing client identifiers", () => {
  const first = createUpstashRateLimitKey("ai-support", "203.0.113.10");
  assert.equal(first, createUpstashRateLimitKey("ai-support", "203.0.113.10"));
  assert.notEqual(first, createUpstashRateLimitKey("ai-support", "203.0.113.11"));
  assert.match(first, /^karvio:ratelimit:ai-support:[a-f0-9]{64}$/);
  assert.equal(first.includes("203.0.113.10"), false);
});

test("allows requests within the limit and rejects requests above it", async () => {
  const results = [[1, 60000], [21, 42000]];
  const fetchImpl = async () => ({
    ok: true,
    json: async () => ({ result: results.shift() }),
  });

  const allowed = await consumeUpstashRateLimit({
    url: "https://example.upstash.io",
    token: "secret-token",
    key: "karvio:test",
    limit: 20,
    windowMs: 60000,
    fetchImpl,
  });
  assert.deepEqual(allowed, { allowed: true, count: 1, retryAfterMs: 60000 });

  const blocked = await consumeUpstashRateLimit({
    url: "https://example.upstash.io",
    token: "secret-token",
    key: "karvio:test",
    limit: 20,
    windowMs: 60000,
    fetchImpl,
  });
  assert.deepEqual(blocked, { allowed: false, count: 21, retryAfterMs: 42000 });
});

test("sends an authenticated atomic Redis EVAL request", async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => ({ result: [2, 30000] }) };
  };

  await consumeUpstashRateLimit({
    url: "https://example.upstash.io/",
    token: "private-token",
    key: "karvio:test",
    limit: 10,
    windowMs: 30000,
    fetchImpl,
  });

  assert.equal(request.url, "https://example.upstash.io");
  assert.equal(request.options.headers.authorization, "Bearer private-token");
  assert.equal(request.options.method, "POST");
  const command = JSON.parse(request.options.body);
  assert.equal(command[0], "EVAL");
  assert.equal(command[2], "1");
  assert.equal(command[3], "karvio:test");
  assert.equal(command[4], "30000");
});

test("fails closed when Upstash is unavailable or returns invalid data", async () => {
  await assert.rejects(
    consumeUpstashRateLimit({
      url: "https://example.upstash.io",
      token: "token",
      key: "key",
      limit: 2,
      windowMs: 1000,
      fetchImpl: async () => ({ ok: false, status: 503 }),
    }),
    /HTTP 503/
  );

  await assert.rejects(
    consumeUpstashRateLimit({
      url: "https://example.upstash.io",
      token: "token",
      key: "key",
      limit: 2,
      windowMs: 1000,
      fetchImpl: async () => ({ ok: true, json: async () => ({ result: "invalid" }) }),
    }),
    /invalid rate-limit response/
  );
});

test("rejects incomplete configuration", async () => {
  await assert.rejects(
    consumeUpstashRateLimit({ url: "", token: "token", key: "key", limit: 2, windowMs: 1000 }),
    /required/
  );
});
