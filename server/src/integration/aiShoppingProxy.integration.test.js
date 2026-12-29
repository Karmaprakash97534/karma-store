const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const aiRoutes = require("../routes/aiRoutes");

async function startApp(router) {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/ai", router);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}/api/v1/ai`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("AI shopping proxy is disabled unless the feature flag is explicitly enabled", async () => {
  const router = aiRoutes.createAiRouter({ env: {}, fetchImpl: async () => {
    throw new Error("fetch must not be called while disabled");
  } });
  const app = await startApp(router);
  try {
    const response = await fetch(`${app.baseUrl}/shopping/search`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "blue shirt" }),
    });
    assert.equal(response.status, 404);
  } finally {
    await app.close();
  }
});

test("AI shopping proxy validates input and forwards only bounded query with server credential", async () => {
  let captured;
  const router = aiRoutes.createAiRouter({
    env: {
      AI_SHOPPING_ENABLED: "true",
      AGENT_RUNTIME_URL: "http://agent.internal/",
      AGENT_SERVICE_TOKEN: "x".repeat(40),
    },
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return {
        ok: true,
        json: async () => ({
          request_id: "run-1",
          query: "blue shirt",
          count: 1,
          products: [{ id: "p-1", name: "Blue Shirt", price: 799, stock: 2 }],
        }),
      };
    },
  });
  const app = await startApp(router);
  try {
    const invalid = await fetch(`${app.baseUrl}/shopping/search`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "x", tenant_id: "attacker" }),
    });
    assert.equal(invalid.status, 400);

    const response = await fetch(`${app.baseUrl}/shopping/search`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "blue shirt", limit: 5 }),
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).products[0].id, "p-1");
    assert.equal(captured.url, "http://agent.internal/internal/v1/shopping/search");
    assert.equal(captured.options.headers.authorization, `Bearer ${"x".repeat(40)}`);
    assert.match(captured.options.headers["x-request-id"], /^[0-9a-f-]{36}$/i);
    assert.equal(response.headers.get("x-request-id"), captured.options.headers["x-request-id"]);
    assert.deepEqual(JSON.parse(captured.options.body), { query: "blue shirt", limit: 5 });
  } finally {
    await app.close();
  }
});

test("AI shopping proxy enforces an in-process request limit", async () => {
  const router = aiRoutes.createAiRouter({
    env: {
      AI_SHOPPING_ENABLED: "true",
      AGENT_RUNTIME_URL: "http://agent.internal",
      AGENT_SERVICE_TOKEN: "x".repeat(40),
    },
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ count: 0, products: [], query: "shirt", request_id: "run" }),
    }),
  });
  const app = await startApp(router);
  try {
    let last;
    for (let i = 0; i < 31; i += 1) {
      last = await fetch(`${app.baseUrl}/shopping/search`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: "shirt" }),
      });
    }
    assert.equal(last.status, 429);
    assert.ok(last.headers.get("retry-after"));
  } finally {
    await app.close();
  }
});


test("AI shopping recommendation proxy validates the grounded answer contract", async () => {
  let forwardedUrl;
  const router = aiRoutes.createAiRouter({
    env: {
      AI_SHOPPING_ENABLED: "true",
      AGENT_RUNTIME_URL: "http://agent.internal",
      AGENT_SERVICE_TOKEN: "x".repeat(40),
    },
    fetchImpl: async (url) => {
      forwardedUrl = url;
      return {
        ok: true,
        json: async () => ({
          request_id: "recommend-1",
          query: "blue shirt",
          answer: "I found one published catalogue match: Blue Shirt (₹799.00; in stock).",
          count: 1,
          products: [{ id: "p-1", name: "Blue Shirt", price: 799, stock: 2 }],
        }),
      };
    },
  });
  const app = await startApp(router);
  try {
    const response = await fetch(`${app.baseUrl}/shopping/recommend`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "blue shirt" }),
    });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.match(body.answer, /Blue Shirt/);
    assert.equal(forwardedUrl, "http://agent.internal/internal/v1/shopping/recommend");
  } finally {
    await app.close();
  }
});

test("AI shopping proxy uses shared Redis rate limiting when configured", async () => {
  let redisCount = 0;
  let redisCalls = 0;
  const router = aiRoutes.createAiRouter({
    env: {
      AI_SHOPPING_ENABLED: "true",
      NODE_ENV: "production",
      AGENT_RUNTIME_URL: "http://agent.internal",
      AGENT_SERVICE_TOKEN: "x".repeat(40),
      UPSTASH_REDIS_REST_URL: "https://redis.example.test",
      UPSTASH_REDIS_REST_TOKEN: "redis-secret-token",
    },
    redisFetchImpl: async (url, options) => {
      redisCalls += 1;
      assert.equal(url, "https://redis.example.test/pipeline");
      assert.equal(options.headers.authorization, "Bearer redis-secret-token");
      const command = JSON.parse(options.body)[0];
      assert.equal(command[0], "EVAL");
      assert.ok(command[1].includes("\n"), "Redis Lua script must contain real line breaks");
      assert.equal(command[1].includes("\\n"), false, "Redis Lua script must not contain escaped newline text");
      redisCount += 1;
      return { ok: true, json: async () => [{ result: [redisCount, 60000] }] };
    },
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ count: 0, products: [], query: "shirt", request_id: "run" }),
    }),
  });
  const app = await startApp(router);
  try {
    let last;
    for (let i = 0; i < 31; i += 1) {
      last = await fetch(`${app.baseUrl}/shopping/search`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: "shirt" }),
      });
    }
    assert.equal(last.status, 429);
    assert.equal(redisCalls, 31);
    assert.ok(last.headers.get("retry-after"));
  } finally {
    await app.close();
  }
});

test("AI shopping fails closed in production when shared Redis is not configured", async () => {
  const router = aiRoutes.createAiRouter({
    env: {
      NODE_ENV: "production",
      AI_SHOPPING_ENABLED: "true",
      AGENT_RUNTIME_URL: "http://agent.internal",
      AGENT_SERVICE_TOKEN: "x".repeat(40),
    },
    fetchImpl: async () => {
      throw new Error("runtime must not be called without shared rate limiting");
    },
  });
  const app = await startApp(router);
  try {
    const response = await fetch(`${app.baseUrl}/shopping/search`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "shirt" }),
    });
    assert.equal(response.status, 503);
  } finally {
    await app.close();
  }
});

test("AI shopping fails closed when the configured shared Redis limiter is unavailable", async () => {
  let runtimeCalled = false;
  const router = aiRoutes.createAiRouter({
    env: {
      NODE_ENV: "production",
      AI_SHOPPING_ENABLED: "true",
      AGENT_RUNTIME_URL: "http://agent.internal",
      AGENT_SERVICE_TOKEN: "x".repeat(40),
      UPSTASH_REDIS_REST_URL: "https://redis.example.test",
      UPSTASH_REDIS_REST_TOKEN: "redis-secret-token",
    },
    redisFetchImpl: async () => {
      throw new Error("simulated Redis outage");
    },
    fetchImpl: async () => {
      runtimeCalled = true;
      throw new Error("agent runtime must not be called when Redis is unavailable");
    },
  });
  const app = await startApp(router);
  try {
    const response = await fetch(`${app.baseUrl}/shopping/search`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "shirt" }),
    });
    assert.equal(response.status, 503);
    assert.equal(runtimeCalled, false);
  } finally {
    await app.close();
  }
});




test("AI shopping proxy rejects non-numeric limits without calling the runtime", async () => {
  let runtimeCalled = false;
  const router = aiRoutes.createAiRouter({
    env: {
      AI_SHOPPING_ENABLED: "true",
      AGENT_RUNTIME_URL: "http://agent.internal",
      AGENT_SERVICE_TOKEN: "x".repeat(40),
    },
    fetchImpl: async () => {
      runtimeCalled = true;
      throw new Error("runtime must not be called for invalid input");
    },
  });
  const app = await startApp(router);
  try {
    for (const limit of [true, "5", 5.5, 0, 21]) {
      const response = await fetch(`${app.baseUrl}/shopping/search`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: "blue shirt", limit }),
      });
      assert.equal(response.status, 400);
    }
    assert.equal(runtimeCalled, false);
  } finally {
    await app.close();
  }
});


test("AI shopping proxy rejects inconsistent or oversized runtime results", async () => {
  const router = aiRoutes.createAiRouter({
    env: {
      AI_SHOPPING_ENABLED: "true",
      AGENT_RUNTIME_URL: "http://agent.internal",
      AGENT_SERVICE_TOKEN: "x".repeat(40),
    },
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        request_id: "run-1",
        query: "blue shirt",
        count: 2,
        products: [{ id: "p-1", name: "Blue Shirt" }],
      }),
    }),
  });
  const app = await startApp(router);
  try {
    const response = await fetch(`${app.baseUrl}/shopping/search`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "blue shirt", limit: 1 }),
    });
    assert.equal(response.status, 502);
  } finally {
    await app.close();
  }
});
