import { expect, test } from "@playwright/test";

const profile = {
  _id: "customer-e2e-001",
  name: "KARVIO Browser Tester",
  email: "browser@example.test",
  phone: "9876543210",
};

async function mockAccountApi(page, { loginStatus = 200 } = {}) {
  await page.route("**/api/v1/customers/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const endpoint = url.pathname.split("/").pop();

    if (request.method() === "POST" && endpoint === "register") {
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ success: true, token: "e2e-customer-token", customer: profile }),
      });
    }
    if (request.method() === "POST" && endpoint === "login") {
      if (loginStatus !== 200) {
        return route.fulfill({
          status: loginStatus,
          contentType: "application/json",
          body: JSON.stringify({ success: false, message: "Invalid email or password." }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, token: "e2e-customer-token", customer: profile }),
      });
    }
    if (request.method() === "GET" && endpoint === "me") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, customer: profile }),
      });
    }
    if (request.method() === "GET" && endpoint === "orders") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, orders: [], pagination: { page: 1, pages: 1, total: 0 } }),
      });
    }
    if (request.method() === "POST" && endpoint === "logout") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true }),
      });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ success: false }) });
  });
}

test("customer can register and reach the protected account view", async ({ page }) => {
  await mockAccountApi(page);
  await page.goto("/account");
  await page.getByRole("tab", { name: "Create account" }).click();
  await page.getByLabel("Full name").fill(profile.name);
  await page.getByLabel("Email address").fill(profile.email);
  await page.getByLabel("Indian mobile number").fill(profile.phone);
  await page.getByLabel("Password").fill("SecurePassword123");
  await page.getByRole("button", { name: "Create KARVIO account" }).click();

  await expect(page.getByRole("heading", { name: `Welcome, ${profile.name}` })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Order history" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("karvioCustomerToken")))
    .toBe("e2e-customer-token");
});

test("customer sees a clear error for invalid login", async ({ page }) => {
  await mockAccountApi(page, { loginStatus: 401 });
  await page.goto("/account");
  await page.getByLabel("Email address").fill(profile.email);
  await page.getByLabel("Password").fill("WrongPassword123");
  await page.getByRole("button", { name: "Sign in securely" }).click();

  await expect(page.getByRole("alert")).toHaveText("Invalid email or password.");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("customer can sign out and the browser token is cleared", async ({ page }) => {
  await mockAccountApi(page);
  await page.goto("/account");
  await page.getByLabel("Email address").fill(profile.email);
  await page.getByLabel("Password").fill("SecurePassword123");
  await page.getByRole("button", { name: "Sign in securely" }).click();
  await expect(page.getByRole("heading", { name: `Welcome, ${profile.name}` })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("karvioCustomerToken")))
    .toBeNull();
});

test("account form remains usable at mobile viewport", async ({ page }) => {
  await mockAccountApi(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in securely" })).toBeVisible();
});
