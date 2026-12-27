"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const orderRoutes = require("./orderRoutes");

async function withServer(run) {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/orders", orderRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    await run(`http://127.0.0.1:${port}/api/v1/orders`);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
}

const validCustomer = {
  customerName: "Test Customer",
  phone: "9876543210",
  shippingAddress: "Test address",
  city: "Hyderabad",
  state: "Telangana",
  pincode: "500001",
  items: [{ productId: "not-a-valid-id", quantity: 1, size: "M" }],
};

async function postOrder(baseUrl, payload) {
  return fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

test("order API rejects missing customer details before database access", async () => {
  await withServer(async (baseUrl) => {
    const response = await postOrder(baseUrl, {});
    assert.equal(response.status, 400);
    assert.equal((await response.json()).success, false);
  });
});

test("order API rejects invalid mobile numbers before database access", async () => {
  await withServer(async (baseUrl) => {
    const response = await postOrder(baseUrl, { ...validCustomer, phone: "12345" });
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /mobile/i);
  });
});

test("order API rejects invalid PIN codes before database access", async () => {
  await withServer(async (baseUrl) => {
    const response = await postOrder(baseUrl, { ...validCustomer, pincode: "123" });
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /PIN/i);
  });
});

test("order API rejects malformed cart product IDs before database access", async () => {
  await withServer(async (baseUrl) => {
    const response = await postOrder(baseUrl, validCustomer);
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /cart|product/i);
  });
});

test("order tracking rejects malformed IDs before database access", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/track/not-an-order?phone=9876543210`);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).success, false);
  });
});

test("admin order list is not exposed without admin authentication", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(baseUrl);
    assert.equal(response.status, 401);
  });
});
