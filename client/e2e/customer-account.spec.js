import { expect, test } from "@playwright/test";

const profile = {
  _id: "customer-e2e-001",
  name: "KARVIO Browser Tester",
  email: "browser@example.test",
  phone: "9876543210",
};

async function mockAccountApi(page, { loginStatus = 200, orders = [], ordersStatus = 200 } = {}) {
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
        status: ordersStatus,
        contentType: "application/json",
        body: JSON.stringify({ success: true, orders, pagination: { page: 1, pages: 1, total: orders.length } }),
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


const seededCart = [{
  key: "product-e2e-001-One Size",
  productId: "product-e2e-001",
  name: "KARVIO Test T-Shirt",
  price: 499,
  size: "One Size",
  stock: 5,
  quantity: 1,
}];

async function openCheckout(page, token) {
  await page.addInitScript(({ cart, customerToken }) => {
    localStorage.setItem("karvioCart", JSON.stringify(cart));
    if (customerToken) sessionStorage.setItem("karvioCustomerToken", customerToken);
  }, { cart: seededCart, customerToken: token });
  await page.goto("/?cart=open");
  await page.getByRole("button", { name: "Proceed to Checkout" }).click();
  await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();
  await page.getByLabel("Full Name").fill("KARVIO Browser Tester");
  await page.getByLabel("Mobile Number").fill("9876543210");
  await page.getByLabel("Full Delivery Address").fill("10 Test Street");
  await page.getByLabel("City").fill("Hyderabad");
  await page.getByLabel("State").fill("Telangana");
  await page.getByLabel("PIN Code").fill("500001");
  // The checkout drawer scrolls independently on narrow screens; bring the submit control into view.
  await page.locator(".checkout-panel").evaluate((panel) => { panel.scrollTop = panel.scrollHeight; });
}

test("authenticated customer can place COD checkout with verified session", async ({ page }) => {
  await mockAccountApi(page);
  let checkoutRequest;
  await page.route("**/api/v1/orders", async (route) => {
    checkoutRequest = {
      authorization: route.request().headers().authorization,
      body: route.request().postDataJSON(),
    };
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ success: true, order: { id: "order-e2e-001", total: 598 } }),
    });
  });
  page.on("dialog", (dialog) => dialog.accept());

  await openCheckout(page, "verified-customer-e2e-token");
  await page.getByRole("button", { name: "Place COD Order" }).click();
  await expect.poll(() => checkoutRequest?.authorization).toBe("Bearer verified-customer-e2e-token");
  expect(checkoutRequest.body.items).toEqual([
    { productId: "product-e2e-001", quantity: 1, size: "One Size" },
  ]);
  expect(checkoutRequest.body.customerName).toBe("KARVIO Browser Tester");
  await expect(page.getByRole("heading", { name: "Checkout" })).toHaveCount(0);
});

test("guest checkout remains available and does not send a customer token", async ({ page }) => {
  await mockAccountApi(page);
  let checkoutAuthorization;
  await page.route("**/api/v1/orders", async (route) => {
    checkoutAuthorization = route.request().headers().authorization;
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ success: true, order: { id: "guest-order-e2e", total: 598 } }),
    });
  });
  page.on("dialog", (dialog) => dialog.accept());

  await openCheckout(page, null);
  await page.getByRole("button", { name: "Place COD Order" }).click();
  await expect.poll(() => checkoutAuthorization).toBeUndefined();
  await expect(page.getByRole("heading", { name: "Checkout" })).toHaveCount(0);
});

test("signed-in customer order history renders only the API-provided account orders", async ({ page }) => {
  const ownedOrder = {
    _id: "owned-order-12345678",
    total: 598,
    status: "Confirmed",
    paymentMethod: "COD",
    paymentStatus: "PENDING",
    createdAt: "2026-12-29T10:00:00.000Z",
    items: [{ productId: "product-e2e-001", name: "KARVIO Test T-Shirt", quantity: 1, price: 499 }],
  };
  await mockAccountApi(page, { orders: [ownedOrder] });
  await page.addInitScript(() => sessionStorage.setItem("karvioCustomerToken", "verified-customer-e2e-token"));
  await page.goto("/account");

  await expect(page.getByText("owned-order-12345678").or(page.getByText("#12345678"))).toBeVisible();
  await expect(page.getByText("KARVIO Test T-Shirt")).toBeVisible();
  await expect(page.getByText("Confirmed")).toBeVisible();
});

test("temporary order-history failure does not sign the customer out", async ({ page }) => {
  await mockAccountApi(page, { ordersStatus: 500 });
  await page.goto("/account");
  await page.getByLabel("Email address").fill(profile.email);
  await page.getByLabel("Password").fill("SecurePassword123");
  await page.getByRole("button", { name: "Sign in securely" }).click();

  await expect(page.getByRole("heading", { name: `Welcome, ${profile.name}` })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText("Order history could not be loaded.");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("karvioCustomerToken")))
    .toBe("e2e-customer-token");
});


test("customer can request password reset without revealing account existence", async ({ page }) => {
  let requestBody;
  await page.route("**/api/v1/customers/forgot-password", async (route) => {
    requestBody = route.request().postDataJSON();
    await route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        message: "If an account exists for that email, password reset instructions will be sent.",
      }),
    });
  });
  await page.goto("/account");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await page.getByLabel("Email address").fill(profile.email);
  await page.getByRole("button", { name: "Send reset instructions" }).click();
  await expect(page.getByRole("status")).toContainText("If an account exists");
  expect(requestBody).toEqual({ email: profile.email });
});

test("customer can set a new password from a reset link", async ({ page }) => {
  let requestBody;
  await page.route("**/api/v1/customers/reset-password", async (route) => {
    requestBody = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, message: "Password updated." }),
    });
  });
  await page.goto("/reset-password?token=sample-reset-token-with-sufficient-length-123456");
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  await page.getByLabel("New password", { exact: true }).fill("Updated-Customer-Password-456!");
  await page.getByLabel("Confirm new password").fill("Updated-Customer-Password-456!");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByRole("status")).toHaveText("Your password has been updated. You can now sign in.");
  expect(requestBody.token).toBe("sample-reset-token-with-sufficient-length-123456");
  expect(requestBody.password).toBe("Updated-Customer-Password-456!");
  await expect(page).toHaveURL(/reset-password$/);
});
