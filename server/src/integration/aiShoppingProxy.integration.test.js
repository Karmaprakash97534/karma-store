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
