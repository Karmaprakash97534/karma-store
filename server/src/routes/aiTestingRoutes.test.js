"use strict";

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const aiTestingRoutes = require("../routes/aiTestingRoutes");
const { signAdminToken } = require("../utils/adminAuth");

const originalSecret = process.env.ADMIN_JWT_SECRET;
process.env.ADMIN_JWT_SECRET = "karvio-test-secret-with-at-least-32-bytes";

async function withServer(run) {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/ai-testing", aiTestingRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}/api/v1/ai-testing`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("AI testing routes reject requests without an admin token", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/modules`);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).success, false);
  });
});

test("AI testing routes return modules to an authenticated admin", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/modules`, {
      headers: { Authorization: `Bearer ${signAdminToken()}` }
    });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.ok(body.modules.includes("seller"));
    assert.equal(body.executionEnabled, false);
  });
});

test("AI testing plans validate input and never claim execution", async () => {
  await withServer(async (baseUrl) => {
    const headers = {
      Authorization: `Bearer ${signAdminToken()}`,
      "Content-Type": "application/json"
    };
    const invalidPriority = await fetch(`${baseUrl}/plans`, {
      method: "POST", headers, body: JSON.stringify({ module: "seller", priority: "urgent" })
    });
    assert.equal(invalidPriority.status, 400);

    const invalidLimit = await fetch(`${baseUrl}/plans`, {
      method: "POST", headers, body: JSON.stringify({ module: "seller", limit: 51 })
    });
    assert.equal(invalidLimit.status, 400);

    const valid = await fetch(`${baseUrl}/plans`, {
      method: "POST", headers, body: JSON.stringify({ module: "seller", priority: "high", limit: 2 })
    });
    const body = await valid.json();
    assert.equal(valid.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.plan.testCases.length, 2);
    assert.equal(body.plan.executionPerformed, false);
    assert.match(body.notice, /No live tests were executed/);
  });
});

after(() => {
  if (originalSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
  else process.env.ADMIN_JWT_SECRET = originalSecret;
});

test("AI testing routes reject an invalid admin token", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/modules`, {
      headers: { Authorization: "Bearer invalid.token.value" }
    });
    assert.equal(response.status, 401);
    const body = await response.json();
    assert.equal(body.success, false);
    assert.match(body.message, /invalid or expired/i);
  });
});

test("AI testing plans reject unsupported module names", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/plans`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${signAdminToken()}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ module: "payments" })
    });
    assert.equal(response.status, 400);
    const body = await response.json();
    assert.equal(body.success, false);
    assert.match(body.message, /Unsupported module/i);
  });
});

test("AI testing plans reject non-integer and below-range limits", async () => {
  await withServer(async (baseUrl) => {
    const headers = {
      Authorization: `Bearer ${signAdminToken()}`,
      "Content-Type": "application/json"
    };
    for (const limit of [0, -1, 1.5, "5"]) {
      const response = await fetch(`${baseUrl}/plans`, {
        method: "POST",
        headers,
        body: JSON.stringify({ module: "product", limit })
      });
      assert.equal(response.status, 400, `Expected limit ${JSON.stringify(limit)} to be rejected`);
    }
  });
});


test("Ollama routes reject unauthenticated requests", async () => {
  await withServer(async (baseUrl) => {
    const status = await fetch(`${baseUrl}/ollama/status`);
    assert.equal(status.status, 401);
    assert.equal((await status.json()).success, false);

    const suggestions = await fetch(`${baseUrl}/ollama/test-suggestions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ module: "order", requirement: "Check stock" })
    });
    assert.equal(suggestions.status, 401);
    assert.equal((await suggestions.json()).success, false);
  });
});

test("Ollama suggestions validate bad input before contacting the local model", async () => {
  await withServer(async (baseUrl) => {
    const headers = {
      Authorization: `Bearer ${signAdminToken()}`,
      "Content-Type": "application/json"
    };
    for (const payload of [
      { module: "payments", requirement: "Check payment" },
      { module: "order", requirement: "   " },
      { module: "order", requirement: 123 },
      { module: "order", requirement: { text: "Check stock" } },
      { module: "order", requirement: "x".repeat(3001) }
    ]) {
      const response = await fetch(`${baseUrl}/ollama/test-suggestions`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload)
      });
      assert.equal(response.status, 400);
      assert.equal((await response.json()).success, false);
    }
  });
});
