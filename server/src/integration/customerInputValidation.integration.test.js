const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const customerRoutes = require("../routes/customerRoutes");

test("customer registration rejects non-string name, email, and phone fields", async (t) => {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/customers", customerRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const url = `http://127.0.0.1:${server.address().port}/api/v1/customers/register`;
  const validFields = {
    name: "KARVIO Customer",
    email: "customer@example.test",
    phone: "9876501234",
    password: "KARVIO-Customer-Password-123!",
  };
  const cases = [
    { name: { value: "Injected Name" } },
    { email: ["customer@example.test"] },
    { phone: { value: "9876501234" } },
    ["KARVIO Customer", "customer@example.test", "9876501234"],
  ];

  for (const malformed of cases) {
    const payload = Array.isArray(malformed) ? malformed : { ...validFields, ...malformed };
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    assert.equal(response.status, 400, "non-string registration fields must fail validation");
  }
});

test("customer login rejects non-string email and password fields", async (t) => {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/customers", customerRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const url = `http://127.0.0.1:${server.address().port}/api/v1/customers/login`;
  const cases = [
    { email: { value: "customer@example.test" }, password: "KARVIO-Customer-Password-123!" },
    { email: "customer@example.test", password: ["KARVIO-Customer-Password-123!"] },
    ["customer@example.test", "KARVIO-Customer-Password-123!"],
  ];

  for (const payload of cases) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    assert.equal(response.status, 400, "non-string login fields must fail validation");
  }
});
