"use strict";

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const productRoutes = require("./productRoutes");
const { signAdminToken } = require("../utils/adminAuth");

const originalSecret = process.env.ADMIN_JWT_SECRET;
process.env.ADMIN_JWT_SECRET = "karvio-test-secret-with-at-least-32-bytes";

after(() => {
  if (originalSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
  else process.env.ADMIN_JWT_SECRET = originalSecret;
});

async function withServer(run) {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/products", productRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    await run(`http://127.0.0.1:${port}/api/v1/products`);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
  }
}

const adminHeaders = () => ({ Authorization: `Bearer ${signAdminToken()}` });

test("product admin catalogue rejects requests without admin authentication", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/admin`);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).success, false);
  });
});

test("product creation rejects negative price before database access", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(baseUrl, {
      method: "POST",
      headers: { ...adminHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test Tee", category: "Clothing", price: -1, stock: 2 })
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /price/i);
  });
});

test("product creation rejects non-integer stock before database access", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(baseUrl, {
      method: "POST",
      headers: { ...adminHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test Tee", category: "Clothing", price: 499, stock: 1.5 })
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /stock/i);
  });
});

test("product creation rejects unsafe image URL protocols", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(baseUrl, {
      method: "POST",
      headers: { ...adminHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test Tee", category: "Clothing", price: 499, stock: 2, image: "javascript:alert(1)" })
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /HTTP or HTTPS/i);
  });
});

test("product update and archive reject malformed IDs before database access", async () => {
  await withServer(async (baseUrl) => {
    const headers = { ...adminHeaders(), "Content-Type": "application/json" };
    const update = await fetch(`${baseUrl}/not-an-id`, {
      method: "PATCH", headers,
      body: JSON.stringify({ name: "Test Tee", category: "Clothing", price: 499, stock: 2 })
    });
    const archive = await fetch(`${baseUrl}/not-an-id`, {
      method: "DELETE", headers
    });
    assert.equal(update.status, 400);
    assert.equal(archive.status, 400);
  });
});

test("product suggestions return empty results for queries shorter than two characters", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/suggestions?q=a`);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(body.suggestions, []);
  });
});

test("product suggestions reject oversized search queries", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/suggestions?q=${"a".repeat(81)}`);
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /too long/i);
  });
});
