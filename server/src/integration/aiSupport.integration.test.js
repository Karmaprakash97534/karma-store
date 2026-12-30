const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { createServer } = require("node:http");
const aiRoutes = require("../routes/aiRoutes");

async function withServer(options, run) {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/ai", aiRoutes.createAiRouter(options));
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { await new Promise((resolve) => server.close(resolve)); }
}

test("AI support proxy forwards only validated messages with server-side credentials", async () => {
  let forwarded;
  await withServer({
    env: { AI_SUPPORT_ENABLED: "true", AGENT_RUNTIME_URL: "https://agent.example", AGENT_SERVICE_TOKEN: "s".repeat(40), NODE_ENV: "test" },
    fetchImpl: async (url, options) => {
      forwarded = { url, options };
      return new Response(JSON.stringify({ request_id: "req-1", intent: "order_status", answer: "Open My Orders.", escalation_required: false }), { status: 200 });
    },
  }, async (base) => {
    const response = await fetch(`${base}/api/v1/ai/support/answer`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Where is my order?" }),
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.success, true);
    assert.equal(body.intent, "order_status");
    assert.equal(forwarded.url, "https://agent.example/internal/v1/support/answer");
    assert.equal(forwarded.options.headers.authorization, `Bearer ${"s".repeat(40)}`);
    assert.equal(JSON.parse(forwarded.options.body).message, "Where is my order?");
  });
});

test("AI support proxy rejects invalid input before calling runtime", async () => {
  let called = false;
  await withServer({
    env: { AI_SUPPORT_ENABLED: "true", AGENT_RUNTIME_URL: "https://agent.example", AGENT_SERVICE_TOKEN: "s".repeat(40), NODE_ENV: "test" },
    fetchImpl: async () => { called = true; throw new Error("should not be called"); },
  }, async (base) => {
    const response = await fetch(`${base}/api/v1/ai/support/answer`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: "x" }),
    });
    assert.equal(response.status, 400);
    assert.equal(called, false);
  });
});

test("AI support proxy fails closed in production when shared rate limiting is missing", async () => {
  let called = false;
  await withServer({
    env: { AI_SUPPORT_ENABLED: "true", AGENT_RUNTIME_URL: "https://agent.example", AGENT_SERVICE_TOKEN: "s".repeat(40), NODE_ENV: "production" },
    fetchImpl: async () => { called = true; throw new Error("should not be called"); },
  }, async (base) => {
    const response = await fetch(`${base}/api/v1/ai/support/answer`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: "Where is my order?" }),
    });
    assert.equal(response.status, 503);
    assert.equal(called, false);
  });
});


test("AI support uses Upstash shared rate limiting in production before calling the agent", async () => {
  const calls = [];
  await withServer({
    env: {
      AI_SUPPORT_ENABLED: "true",
      AGENT_RUNTIME_URL: "https://agent.example",
      AGENT_SERVICE_TOKEN: "s".repeat(40),
      NODE_ENV: "production",
      UPSTASH_REDIS_REST_URL: "https://redis.example",
      UPSTASH_REDIS_REST_TOKEN: "redis-secret",
    },
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url === "https://redis.example") {
        return new Response(JSON.stringify({ result: [1, 60000] }), { status: 200 });
      }
      return new Response(JSON.stringify({ intent: "general", answer: "Hello." }), { status: 200 });
    },
  }, async (base) => {
    const response = await fetch(`${base}/api/v1/ai/support/answer`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Hello, can you help?" }),
    });
    assert.equal(response.status, 200);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, "https://redis.example");
    assert.equal(calls[0].options.headers.authorization, "Bearer redis-secret");
    assert.equal(JSON.parse(calls[0].options.body)[0], "EVAL");
    assert.equal(calls[1].url, "https://agent.example/internal/v1/support/answer");
  });
});

test("AI support stops at the shared rate limit when Upstash denies a request", async () => {
  let agentCalled = false;
  await withServer({
    env: {
      AI_SUPPORT_ENABLED: "true",
      AGENT_RUNTIME_URL: "https://agent.example",
      AGENT_SERVICE_TOKEN: "s".repeat(40),
      NODE_ENV: "production",
      UPSTASH_REDIS_REST_URL: "https://redis.example",
      UPSTASH_REDIS_REST_TOKEN: "redis-secret",
    },
    fetchImpl: async (url) => {
      if (url === "https://redis.example") {
        return new Response(JSON.stringify({ result: [21, 30000] }), { status: 200 });
      }
      agentCalled = true;
      return new Response("{}", { status: 200 });
    },
  }, async (base) => {
    const response = await fetch(`${base}/api/v1/ai/support/answer`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Hello, can you help?" }),
    });
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("retry-after"), "30");
    assert.equal(agentCalled, false);
  });
});

test("AI support fails closed when Upstash returns an error in production", async () => {
  let agentCalled = false;
  await withServer({
    env: {
      AI_SUPPORT_ENABLED: "true",
      AGENT_RUNTIME_URL: "https://agent.example",
      AGENT_SERVICE_TOKEN: "s".repeat(40),
      NODE_ENV: "production",
      UPSTASH_REDIS_REST_URL: "https://redis.example",
      UPSTASH_REDIS_REST_TOKEN: "redis-secret",
    },
    fetchImpl: async (url) => {
      if (url === "https://redis.example") return new Response("unavailable", { status: 503 });
      agentCalled = true;
      return new Response("{}", { status: 200 });
    },
  }, async (base) => {
    const response = await fetch(`${base}/api/v1/ai/support/answer`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Hello, can you help?" }),
    });
    assert.equal(response.status, 503);
    assert.equal(agentCalled, false);
  });
});


test("AI support remains disabled by default and does not call the runtime", async () => {
  let called = false;
  await withServer({
    env: { NODE_ENV: "test", AGENT_RUNTIME_URL: "https://agent.example", AGENT_SERVICE_TOKEN: "s".repeat(40) },
    fetchImpl: async () => { called = true; throw new Error("runtime must not be called"); },
  }, async (base) => {
    const response = await fetch(`${base}/api/v1/ai/support/answer`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Please help me find a product." }),
    });
    assert.equal(response.status, 503);
    assert.equal(called, false);
  });
});

test("AI support rejects a short service token without forwarding credentials", async () => {
  let called = false;
  await withServer({
    env: { AI_SUPPORT_ENABLED: "true", AGENT_RUNTIME_URL: "https://agent.example", AGENT_SERVICE_TOKEN: "short", NODE_ENV: "test" },
    fetchImpl: async () => { called = true; throw new Error("runtime must not be called"); },
  }, async (base) => {
    const response = await fetch(`${base}/api/v1/ai/support/answer`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Please help me find a product." }),
    });
    assert.equal(response.status, 503);
    assert.equal(called, false);
    const body = await response.json();
    assert.equal(JSON.stringify(body).includes("short"), false);
  });
});

test("AI support rejects an invalid agent response without exposing its payload", async () => {
  await withServer({
    env: { AI_SUPPORT_ENABLED: "true", AGENT_RUNTIME_URL: "https://agent.example", AGENT_SERVICE_TOKEN: "s".repeat(40), NODE_ENV: "test" },
    fetchImpl: async () => new Response(JSON.stringify({ debug: "private-runtime-detail" }), { status: 200 }),
  }, async (base) => {
    const response = await fetch(`${base}/api/v1/ai/support/answer`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Please help me find a product." }),
    });
    assert.equal(response.status, 502);
    const body = await response.json();
    assert.equal(body.success, false);
    assert.equal(JSON.stringify(body).includes("private-runtime-detail"), false);
  });
});

test("AI support converts agent runtime errors into a safe unavailable response", async () => {
  await withServer({
    env: { AI_SUPPORT_ENABLED: "true", AGENT_RUNTIME_URL: "https://agent.example", AGENT_SERVICE_TOKEN: "s".repeat(40), NODE_ENV: "test" },
    fetchImpl: async () => new Response("upstream failure details", { status: 503 }),
  }, async (base) => {
    const response = await fetch(`${base}/api/v1/ai/support/answer`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Please help me find a product." }),
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(JSON.stringify(body).includes("upstream failure details"), false);
  });
});


test("AI support rejects messages longer than 2,000 characters before calling runtime", async () => {
  let called = false;
  await withServer({
    env: { AI_SUPPORT_ENABLED: "true", AGENT_RUNTIME_URL: "https://agent.example", AGENT_SERVICE_TOKEN: "s".repeat(40), NODE_ENV: "test" },
    fetchImpl: async () => { called = true; throw new Error("runtime must not be called"); },
  }, async (base) => {
    const response = await fetch(`${base}/api/v1/ai/support/answer`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "a".repeat(2001) }),
    });
    assert.equal(response.status, 400);
    assert.equal(called, false);
  });
});

test("AI support returns a safe unavailable response when runtime JSON is malformed", async () => {
  await withServer({
    env: { AI_SUPPORT_ENABLED: "true", AGENT_RUNTIME_URL: "https://agent.example", AGENT_SERVICE_TOKEN: "s".repeat(40), NODE_ENV: "test" },
    fetchImpl: async () => new Response("{not-json", { status: 200, headers: { "content-type": "application/json" } }),
  }, async (base) => {
    const response = await fetch(`${base}/api/v1/ai/support/answer`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Please help me find a product." }),
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.success, false);
  });
});

test("AI support returns a safe unavailable response when runtime times out", async () => {
  await withServer({
    env: { AI_SUPPORT_ENABLED: "true", AGENT_RUNTIME_URL: "https://agent.example", AGENT_SERVICE_TOKEN: "s".repeat(40), NODE_ENV: "test" },
    fetchImpl: async (_url, options) => {
      assert.ok(options.signal instanceof AbortSignal);
      const error = new Error("simulated runtime timeout");
      error.name = "AbortError";
      throw error;
    },
  }, async (base) => {
    const response = await fetch(`${base}/api/v1/ai/support/answer`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Please help me find a product." }),
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.success, false);
  });
});
