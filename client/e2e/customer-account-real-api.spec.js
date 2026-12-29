/* global process */
import { expect, test } from "@playwright/test";

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const customer = {
  name: "KARVIO Real API Tester",
  email: `real-api-${suffix}@example.test`,
  phone: String(9000000000 + Math.floor(Math.random() * 99999999)).slice(0, 10),
  password: "RealApiTestPassword123",
};

test("customer registration, protected profile, order history and logout use the real Express API", async ({ page, request }) => {
  const apiBase = process.env.KARVIO_E2E_API_URL || "http://127.0.0.1:5000";
  const registerResponsePromise = page.waitForResponse((response) =>
    response.url().endsWith("/api/v1/customers/register") && response.request().method() === "POST"
  );

  await page.goto("/account");
  await page.getByRole("tab", { name: "Create account" }).click();
  await page.getByLabel("Full name").fill(customer.name);
  await page.getByLabel("Email address").fill(customer.email);
  await page.getByLabel("Indian mobile number").fill(customer.phone);
  await page.getByLabel("Password").fill(customer.password);
  await page.getByRole("button", { name: "Create KARVIO account" }).click();

  const registerResponse = await registerResponsePromise;
  expect(registerResponse.status()).toBe(201);
  await expect(page.getByRole("heading", { name: `Welcome, ${customer.name}` })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Order history" })).toBeVisible();

  const token = await page.evaluate(() => sessionStorage.getItem("karvioCustomerToken"));
  expect(token).toBeTruthy();

  const profileResponse = await request.get(`${apiBase}/api/v1/customers/me`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(profileResponse.status()).toBe(200);
  const profile = await profileResponse.json();
  expect(profile.customer.email).toBe(customer.email);

  const historyResponse = await request.get(`${apiBase}/api/v1/customers/orders`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(historyResponse.status()).toBe(200);
  const history = await historyResponse.json();
  expect(history.success).toBe(true);
  expect(history.pagination.total).toBe(0);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("karvioCustomerToken"))).toBeNull();

  const revokedProfileResponse = await request.get(`${apiBase}/api/v1/customers/me`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(revokedProfileResponse.status()).toBe(401);

  // Re-authenticate through the real login form to verify password checking.
  await page.getByLabel("Email address").fill(customer.email);
  await page.getByLabel("Password").fill(customer.password);
  await page.getByRole("button", { name: "Sign in securely" }).click();
  await expect(page.getByRole("heading", { name: `Welcome, ${customer.name}` })).toBeVisible();
});
