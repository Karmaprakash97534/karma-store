/* global process */
import mongoose from "mongoose";
import { expect, test } from "@playwright/test";
import Product from "../../server/src/models/Product.js";
import Order from "../../server/src/models/Order.js";
import Customer from "../../server/src/models/Customer.js";

const apiBase = process.env.KARVIO_E2E_API_URL || "http://127.0.0.1:5000";

function uniqueSuffix() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function seedProduct() {
  const suffix = uniqueSuffix();
  const product = await Product.create({
    name: `KARVIO Browser Checkout ${suffix}`,
    slug: `karvio-browser-checkout-${suffix.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`,
    category: "Fashion",
    description: "Disposable product for real-browser checkout coverage.",
    price: 499,
    sizes: ["M"],
    stock: 8,
    active: true,
  });
  return product;
}

async function fillCheckout(page, customer) {
  const proceedButton = page.getByRole("button", { name: "Proceed to Checkout" });
  await page.locator(".cart-items").evaluate((items) => {
    items.scrollTop = items.scrollHeight;
  });
  await proceedButton.scrollIntoViewIfNeeded();
  const checkoutGeometry = await proceedButton.evaluate((button) => {
    const panel = button.closest(".cart-panel");
    const summary = button.closest(".cart-summary");
    const rect = button.getBoundingClientRect();
    const summaryRect = summary.getBoundingClientRect();
    const centerX = Math.max(0, Math.min(window.innerWidth - 1, rect.left + rect.width / 2));
    const centerY = Math.max(0, Math.min(window.innerHeight - 1, rect.top + rect.height / 2));
    const hit = document.elementFromPoint(centerX, centerY);
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      panel: { top: panel.getBoundingClientRect().top, bottom: panel.getBoundingClientRect().bottom, height: panel.getBoundingClientRect().height, scrollHeight: panel.scrollHeight, clientHeight: panel.clientHeight },
      summary: { top: summaryRect.top, bottom: summaryRect.bottom, height: summaryRect.height },
      button: { top: rect.top, bottom: rect.bottom, height: rect.height, visible: rect.bottom > 0 && rect.top < window.innerHeight },
      hitTarget: hit ? { tag: hit.tagName, className: typeof hit.className === "string" ? hit.className : "", text: (hit.textContent || "").trim().slice(0, 80) } : null,
    };
  });
  console.log("KARVIO checkout hit-test:", JSON.stringify(checkoutGeometry));
  expect(checkoutGeometry.hitTarget?.tag).toBe("BUTTON");
  expect(checkoutGeometry.hitTarget?.className).toContain("continue-button");

  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) {
    // Use genuine touch input on emulated mobile devices after verifying the hit target.
    const buttonBox = await proceedButton.boundingBox();
    expect(buttonBox).toBeTruthy();
    await page.touchscreen.tap(
      buttonBox.x + buttonBox.width / 2,
      buttonBox.y + buttonBox.height / 2
    );
  } else {
    await proceedButton.click();
  }
  await expect(page.getByRole("heading", { name: "Checkout", exact: true })).toBeVisible();
  await page.getByLabel("Full Name").fill(customer.name);
  await page.getByLabel("Mobile Number").fill(customer.phone);
  await page.getByLabel("Full Delivery Address").fill("KARVIO E2E Test Address");
  await page.getByLabel("City").fill("Hyderabad");
  await page.getByLabel("State").fill("Telangana");
  await page.getByLabel("PIN Code").fill("500001");
  const checkoutForm = page.locator(".checkout-form");
  await checkoutForm.evaluate((form) => {
    form.scrollTop = form.scrollHeight;
  });
  const placeOrderButton = page.getByRole("button", { name: "Place COD Order" });
  await placeOrderButton.scrollIntoViewIfNeeded();
  const submitHitTarget = await placeOrderButton.evaluate((button) => {
    const rect = button.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return {
      button: { top: rect.top, bottom: rect.bottom, height: rect.height },
      hitTarget: hit ? { tag: hit.tagName, className: typeof hit.className === "string" ? hit.className : "" } : null,
    };
  });
  console.log("KARVIO checkout submit hit-test:", JSON.stringify(submitHitTarget));
  expect(submitHitTarget.hitTarget?.tag).toBe("BUTTON");
  expect(submitHitTarget.hitTarget?.className).toContain("place-order-button");
}

async function addSeededProduct(page, productName) {
  await page.goto("/");
  await page.getByPlaceholder("Search for products, brands and more").fill(productName);
  const productCard = page.locator(".product-card").filter({ hasText: productName });
  await expect(productCard).toBeVisible();
  await productCard.getByRole("button", { name: `Add ${productName} to cart` }).click();
  await expect(page.getByRole("heading", { name: "Your Shopping Cart" })).toBeVisible();
}

test("real browser customer journey registers, checks out, verifies ownership and signs out", async ({ page }) => {
  const mongoUri = process.env.MONGODB_URI;
  expect(mongoUri, "CI must provide the isolated test MongoDB URI").toBeTruthy();
  await mongoose.connect(mongoUri);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `198.51.${1 + Math.floor(Math.random() * 254)}.${1 + Math.floor(Math.random() * 254)}` });
  let product;
  let orderId;
  let email;
  let customerId;

  const suffix = uniqueSuffix();
  const customer = {
    name: "KARVIO Browser Customer",
    email: `browser-checkout-${suffix}@example.test`,
    phone: String(9000000000 + Math.floor(Math.random() * 99999999)).slice(0, 10),
    password: "BrowserCheckoutPassword123",
  };
  email = customer.email;

  const dialogMessages = [];
  page.on("dialog", async (dialog) => {
    dialogMessages.push(dialog.message());
    await dialog.accept();
  });

  try {
    product = await seedProduct();

    await page.goto("/account");
    await page.getByRole("tab", { name: "Create account" }).click();
    await page.getByLabel("Full name").fill(customer.name);
    await page.getByLabel("Email address").fill(customer.email);
    await page.getByLabel("Indian mobile number").fill(customer.phone);
    await page.getByLabel("Password").fill(customer.password);
    const registration = page.waitForResponse((response) =>
      response.url().endsWith("/api/v1/customers/register") && response.request().method() === "POST"
    );
    await page.getByRole("button", { name: "Create KARVIO account" }).click();
    const registrationResponse = await registration;
    expect(registrationResponse.status()).toBe(201);
    await expect(page.getByRole("heading", { name: `Welcome, ${customer.name}` })).toBeVisible();

    const registered = await registrationResponse.json();
    customerId = registered.customer.id;
    expect(customerId).toBeTruthy();

    await addSeededProduct(page, product.name);
    await fillCheckout(page, customer);

    const checkoutResponsePromise = page.waitForResponse((response) =>
      response.url().endsWith("/api/v1/orders") && response.request().method() === "POST"
    );
    const placeOrderButton = page.getByRole("button", { name: "Place COD Order" });
    if (await page.evaluate(() => navigator.maxTouchPoints > 0)) {
      const box = await placeOrderButton.boundingBox();
      expect(box).toBeTruthy();
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    } else {
      await placeOrderButton.click();
    }
    const checkoutResponse = await checkoutResponsePromise;
    expect(checkoutResponse.status()).toBe(201);
    const checkoutBody = await checkoutResponse.json();
    orderId = checkoutBody.order.id;
    expect(orderId).toBeTruthy();
    await expect.poll(() => dialogMessages.some((message) => message.includes("Order successfully placed!"))).toBe(true);

    const storedOrder = await Order.findById(orderId).lean();
    expect(storedOrder).toBeTruthy();
    expect(String(storedOrder.customerId)).toBe(String(customerId));
    expect(storedOrder.paymentMethod).toBe("COD");

    await page.goto("/account");
    await expect(page.getByRole("heading", { name: "Order history" })).toBeVisible();
    await expect(page.getByText(product.name)).toBeVisible();

    const token = await page.evaluate(() => sessionStorage.getItem("karvioCustomerToken"));
    expect(token).toBeTruthy();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("karvioCustomerToken"))).toBeNull();

    const revokedProfile = await page.request.get(`${apiBase}/api/v1/customers/me`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(revokedProfile.status()).toBe(401);
  } finally {
    if (orderId) await Order.deleteOne({ _id: orderId });
    if (email) {
      await Customer.deleteMany({ email });
    }
    if (product?._id) await Product.deleteOne({ _id: product._id });
    await mongoose.disconnect();
  }
});

test("real browser guest checkout creates an unowned COD order", async ({ page }) => {
  const mongoUri = process.env.MONGODB_URI;
  expect(mongoUri, "CI must provide the isolated test MongoDB URI").toBeTruthy();
  await mongoose.connect(mongoUri);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `198.51.${1 + Math.floor(Math.random() * 254)}.${1 + Math.floor(Math.random() * 254)}` });
  let product;
  let orderId;

  const guest = {
    name: "KARVIO Guest Browser",
    phone: "9876543210",
  };
  const dialogMessages = [];
  page.on("dialog", async (dialog) => {
    dialogMessages.push(dialog.message());
    await dialog.accept();
  });

  try {
    product = await seedProduct();
    await addSeededProduct(page, product.name);
    await fillCheckout(page, guest);

    const checkoutResponsePromise = page.waitForResponse((response) =>
      response.url().endsWith("/api/v1/orders") && response.request().method() === "POST"
    );
    const placeOrderButton = page.getByRole("button", { name: "Place COD Order" });
    if (await page.evaluate(() => navigator.maxTouchPoints > 0)) {
      const box = await placeOrderButton.boundingBox();
      expect(box).toBeTruthy();
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    } else {
      await placeOrderButton.click();
    }
    const checkoutResponse = await checkoutResponsePromise;
    expect(checkoutResponse.status()).toBe(201);
    orderId = (await checkoutResponse.json()).order.id;

    await expect.poll(() => dialogMessages.some((message) => message.includes("Order successfully placed!"))).toBe(true);
    const storedOrder = await Order.findById(orderId).lean();
    expect(storedOrder).toBeTruthy();
    expect(storedOrder.customerId).toBeNull();
    expect(storedOrder.paymentMethod).toBe("COD");
  } finally {
    if (orderId) await Order.deleteOne({ _id: orderId });
    if (product?._id) await Product.deleteOne({ _id: product._id });
    await mongoose.disconnect();
  }
});
