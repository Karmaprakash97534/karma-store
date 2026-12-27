"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const sellerRoutes = require("./sellerRoutes");

async function withServer(run) {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/sellers", sellerRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    await run(`http://127.0.0.1:${port}/api/v1/sellers`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("seller application API rejects invalid input before database access", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/applications`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessName: "Test Shop", ownerName: "Test Owner", email: "not-an-email", phone: "123", businessAddress: "Test address" })
    });
    const body = await response.json();
    assert.equal(response.status, 400);
    assert.equal(body.success, false);
    assert.match(body.message, /email|mobile/i);
  });
});

test("seller application API rejects missing required fields", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/applications`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).success, false);
  });
});

test("seller application records are not exposed without admin authentication", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/applications`);
    assert.equal(response.status, 401);
  });
});

test("seller profile and inventory routes reject requests without seller authentication", async () => {
  await withServer(async (baseUrl) => {
    const profile = await fetch(`${baseUrl}/me`);
    const inventory = await fetch(`${baseUrl}/me/products`);
    assert.equal(profile.status, 401);
    assert.equal(inventory.status, 401);
  });
});
