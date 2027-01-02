"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const PaymentAttempt = require("../models/PaymentAttempt");
const Product = require("../models/Product");
const { reconcileUnknownRazorpayOrders } = require("../reconcileRazorpayAttempts");
const razorpayCheckoutRoutes = require("../routes/razorpayPaymentRoutes");

test("accepted Razorpay order timeout is reconciled and same-key retry reuses it", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI replica-set MongoDB service");

  const previousKeyId = process.env.RAZORPAY_KEY_ID;
  process.env.RAZORPAY_KEY_ID = "rzp_test_karvio_ci";
  await mongoose.connect(uri);

  const suffix = `${process.pid}-${Date.now()}`;
  const idempotencyKey = `timeout-recovery-${suffix}`;
  const receipt = `kv-recovery-${suffix}`;
  const providerOrderId = `order_recovery${Date.now()}`;
  const product = await Product.create({
    name: "Razorpay timeout recovery product",
    slug: `razorpay-timeout-recovery-${suffix}`,
    category: "Testing",
    price: 125,
    stock: 4,
    sizes: ["M"],
    active: true,
  });
  const order = await Order.create({
    customer: {
      name: "KARVIO Recovery Test",
      phone: "9876543210",
      address: "Test Street",
      city: "Hyderabad",
      state: "Telangana",
      pincode: "500001",
    },
    items: [{
      productId: product._id,
      name: product.name,
      price: 125,
      size: "M",
      quantity: 1,
    }],
    subtotal: 125,
    shippingFee: 0,
    total: 125,
    paymentMethod: "Razorpay",
    paymentStatus: "PENDING",
    status: "Pending",
    stockState: "reserved",
  });
  const attempt = await PaymentAttempt.create({
    orderId: order._id,
    amountPaise: 12500,
    currency: "INR",
    idempotencyKey,
    razorpayReceipt: receipt,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    status: "CREATED",
    failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN",
  });

  const app = express();
  app.use(express.json());
  app.use("/api/v1/razorpay", razorpayCheckoutRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  try {
    // Simulate Razorpay having accepted the order even though the original
    // checkout request timed out before receiving its response.
    let lookupCount = 0;
    const summary = await reconcileUnknownRazorpayOrders({
      mongoUri: uri,
      attemptIds: [attempt._id],
      fetchOrders: async ({ receipt: requestedReceipt }) => {
        lookupCount += 1;
        assert.equal(requestedReceipt, receipt);
        return [{
          id: providerOrderId,
          amount: attempt.amountPaise,
          currency: "INR",
          receipt,
          status: "created",
        }];
      },
    });

    assert.equal(lookupCount, 1);
    assert.equal(summary.examined, 1);
    assert.equal(summary.linked, 1);
    assert.equal(summary.notFound, 0);
    const recovered = await PaymentAttempt.findById(attempt._id).lean();
    assert.equal(recovered.razorpayOrderId, providerOrderId);
    assert.equal(recovered.failureCode, null);
    assert.equal(recovered.status, "CREATED");

    // Retrying with the original idempotency key must return the recovered
    // provider order, not reserve stock or create a second provider order.
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/v1/razorpay/orders`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerName: "KARVIO Recovery Test",
          phone: "9876543210",
          shippingAddress: "Test Street",
          city: "Hyderabad",
          state: "Telangana",
          pincode: "500001",
          idempotencyKey,
          items: [{ productId: String(product._id), quantity: 1, size: "M" }],
        }),
      }
    );
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.reused, true);
    assert.equal(body.payment.orderId, providerOrderId);
    assert.equal(body.payment.attemptId, String(attempt._id));
    assert.equal(await PaymentAttempt.countDocuments({ idempotencyKey }), 1);
    assert.equal((await Product.findById(product._id).lean()).stock, 4);
    assert.equal(await Order.countDocuments({ _id: order._id }), 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await Product.deleteOne({ _id: product._id });
    await Order.deleteOne({ _id: order._id });
    await PaymentAttempt.deleteOne({ _id: attempt._id });
    await mongoose.disconnect();
    if (previousKeyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = previousKeyId;
  }
});
