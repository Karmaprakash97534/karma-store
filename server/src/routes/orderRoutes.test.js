"use strict";

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const orderRoutes = require("./orderRoutes");
const { signAdminToken } = require("../utils/adminAuth");

const originalAdminSecret = process.env.ADMIN_JWT_SECRET;
process.env.ADMIN_JWT_SECRET = "karvio-order-test-secret-with-32-bytes";

after(() => {
  if (originalAdminSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
  else process.env.ADMIN_JWT_SECRET = originalAdminSecret;
});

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


test("order tracking rejects invalid phone numbers before database access", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/track/507f1f77bcf86cd799439011?phone=12345`);
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /mobile/i);
  });
});

test("order status endpoint requires admin authentication", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/507f1f77bcf86cd799439011/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "Delivered" })
    });
    assert.equal(response.status, 401);
  });
});

test("order status update rejects malformed IDs before database access", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/not-an-id/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${signAdminToken()}`
      },
      body: JSON.stringify({ status: "Delivered" })
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /order ID/i);
  });
});

test("order status update rejects unsupported statuses before database access", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/507f1f77bcf86cd799439011/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${signAdminToken()}`
      },
      body: JSON.stringify({ status: "Refunded" })
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /status/i);
  });
});
