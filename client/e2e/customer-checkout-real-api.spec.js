/* global process */
import mongoose from "mongoose";
import { expect, test } from "@playwright/test";
import Product from "../../server/src/models/Product.js";
import Customer from "../../server/src/models/Customer.js";
import Order from "../../server/src/models/Order.js";

const suffix = ` ${Date.now()}-${Math.random().toString(16).slice(2)}`.trim();
const emailA = `checkout-a-${suffix}@example.test`;
const emailB = `checkout-b-${suffix}@example.test`;
const phoneA = String(9000000000 + Math.floor(Math.random() * 99999999)).slice(0, 10);
const phoneB = String(9000000000 + Math.floor(Math.random() * 99999999)).slice(0, 10);
const password = "RealApiCheckoutPassword123";
const productSlug = `karvio-e2e-checkout-${suffix.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`;
const productId = new mongoose.Types.ObjectId();

let product;

async function registerCustomer(request, apiBase, headers, name, email, phone) {
  const response = await request.post(`${apiBase}/api/v1/customers/register`, {
    headers,
    data: { name, email, phone, password },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).customer;
}

async function placeCodOrder(request, apiBase, clientHeaders, token, customer, forgedCustomerId, productId) {
  const response = await request.post(`${apiBase}/api/v1/orders`, {
    headers: { ...clientHeaders, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    data: {
      customerName: customer.name,
      phone: customer.phone,
      shippingAddress: "KARVIO automated test address",
      city: "Hyderabad",
      state: "Telangana",
      pincode: "500001",
      ...(forgedCustomerId ? { customerId: forgedCustomerId } : {}),
      items: [{ productId: String(productId), quantity: 1, size: "M" }],
    },
  });
  expect(response.status()).toBe(201);
  const body = await response.json();
  expect(body.success).toBe(true);
  expect(body.order.id).toBeTruthy();
  return body.order.id;
}

test("real COD checkout enforces token ownership, isolates order history, and preserves guest checkout", async ({ request }) => {
  const mongoUri = process.env.MONGODB_URI;
  const apiBase = process.env.KARVIO_E2E_API_URL || "http://127.0.0.1:5000";
  expect(mongoUri, "CI must provide an isolated test MongoDB URI").toBeTruthy();

  const clientHeaders = { "x-forwarded-for": `198.51.100.${1 + Math.floor(Math.random() * 250)}` };
  await mongoose.connect(mongoUri);
  product = await Product.create({
    _id: productId,
    name: "KARVIO E2E Checkout Product",
    slug: productSlug,
    category: "Fashion",
    price: 499,
    sizes: ["M"],
    stock: 10,
    active: true,
  });

  try {
    const customerA = await registerCustomer(request, apiBase, clientHeaders, "KARVIO Checkout A", emailA, phoneA);
    const customerB = await registerCustomer(request, apiBase, clientHeaders, "KARVIO Checkout B", emailB, phoneB);

    const tokenAResponse = await request.post(`${apiBase}/api/v1/customers/login`, {
      headers: clientHeaders,
      data: { email: emailA, password },
    });
    const tokenBResponse = await request.post(`${apiBase}/api/v1/customers/login`, {
      headers: clientHeaders,
      data: { email: emailB, password },
    });
    expect(tokenAResponse.status()).toBe(200);
    expect(tokenBResponse.status()).toBe(200);
    const tokenA = (await tokenAResponse.json()).token;
    const tokenB = (await tokenBResponse.json()).token;

    const orderAId = await placeCodOrder(request, apiBase, clientHeaders, tokenA, {
      name: customerA.name, phone: customerA.phone,
    }, customerB.id, product._id);
    const orderBId = await placeCodOrder(request, apiBase, clientHeaders, tokenB, {
      name: customerB.name, phone: customerB.phone,
    }, customerA.id, product._id);

    const [orderA, orderB] = await Promise.all([
      Order.findById(orderAId).lean(),
      Order.findById(orderBId).lean(),
    ]);
    expect(String(orderA.customerId)).toBe(String(customerA.id));
    expect(String(orderB.customerId)).toBe(String(customerB.id));

    const [historyAResponse, historyBResponse] = await Promise.all([
      request.get(`${apiBase}/api/v1/customers/orders`, { headers: { ...clientHeaders, authorization: `Bearer ${tokenA}` } }),
      request.get(`${apiBase}/api/v1/customers/orders`, { headers: { ...clientHeaders, authorization: `Bearer ${tokenB}` } }),
    ]);
    expect(historyAResponse.status()).toBe(200);
    expect(historyBResponse.status()).toBe(200);
    const [historyA, historyB] = await Promise.all([historyAResponse.json(), historyBResponse.json()]);
    expect(historyA.orders.map((order) => String(order._id))).toContain(String(orderAId));
    expect(historyA.orders.map((order) => String(order._id))).not.toContain(String(orderBId));
    expect(historyB.orders.map((order) => String(order._id))).toContain(String(orderBId));
    expect(historyB.orders.map((order) => String(order._id))).not.toContain(String(orderAId));

    const guestOrderId = await placeCodOrder(request, apiBase, clientHeaders, null, {
      name: "KARVIO Guest Checkout", phone: "9876543210",
    }, null, product._id);
    const guestOrder = await Order.findById(guestOrderId).lean();
    expect(guestOrder).toBeTruthy();
    expect(guestOrder.customerId).toBeNull();
  } finally {
    await Order.deleteMany({ "items.productId": product._id });
    await Customer.deleteMany({ email: { $in: [emailA, emailB] } });
    await Product.deleteOne({ _id: product._id });
    await mongoose.disconnect();
  }
});
