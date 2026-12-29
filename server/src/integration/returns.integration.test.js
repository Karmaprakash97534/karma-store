const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const ReturnRequest = require("../models/ReturnRequest");
const orderRoutes = require("../routes/orderRoutes");
const { signAdminToken } = require("../utils/adminAuth");
const { createRateLimitKey } = require("../utils/sellerRateLimit");

test("customer returns require delivered orders and refunds require an external reference", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB service");
  const previousSecret = process.env.ADMIN_JWT_SECRET;
  process.env.ADMIN_JWT_SECRET = "karvio-ci-admin-secret-at-least-32-bytes-long";

  const suffix = `${process.pid}-${Date.now()}`;
  const phone = "9876543218";
  const orderIds = [];
  const returnIds = [];
  let server;

  try {
    await mongoose.connect(uri);
    await Promise.all([Order.init(), ReturnRequest.init()]);
    const order = await Order.create({
      customer: {
        name: "Return Test Customer",
        phone,
        address: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [{
        productId: new mongoose.Types.ObjectId(),
        name: "Return Test Shirt",
        price: 499,
        size: "M",
        quantity: 2,
      }],
      subtotal: 998,
      shippingFee: 99,
      total: 1097,
      paymentMethod: "COD",
      status: "Pending",
    });
    orderIds.push(order._id);

    const app = express();
    // Pin the test client IP so rate-limit assertions clear the exact shared key.
    app.set("trust proxy", true);
    app.use(express.json());
    app.use("/api/v1/orders", orderRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    async function customerRequest(path, body) {
      const response = await fetch(baseUrl + path, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.17" },
        body: JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    }
    async function adminRequest(path, options = {}, authenticated = true) {
      const response = await fetch(baseUrl + path, {
        ...options,
        headers: {
          ...(options.body ? { "content-type": "application/json" } : {}),
          ...(authenticated ? { authorization: `Bearer ${signAdminToken()}` } : {}),
        },
      });
      return { status: response.status, body: await response.json() };
    }

    const unauthenticatedQueue = await adminRequest("/api/v1/orders/admin/returns", {}, false);
    assert.equal(unauthenticatedQueue.status, 401);

    const pendingOrderReturn = await customerRequest(`/api/v1/orders/${order._id}/returns`, {
      phone, itemIndex: 0, quantity: 1, reason: "Size or fit",
    });
    assert.equal(pendingOrderReturn.status, 409);

    await Order.updateOne({ _id: order._id }, { $set: { status: "Delivered", deliveredAt: new Date() } });
    await Order.updateOne({ _id: order._id }, { $set: { deliveredAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) } });
    const expiredWindow = await customerRequest(`/api/v1/orders/${order._id}/returns`, {
      phone, itemIndex: 0, quantity: 2, reason: "Size or fit",
    });
    assert.equal(expiredWindow.status, 409, "return requests after seven days must be rejected");
    await Order.updateOne({ _id: order._id }, { $set: { deliveredAt: new Date() } });
    const uncollectedCodReturn = await customerRequest(`/api/v1/orders/${order._id}/returns`, {
      phone, itemIndex: 0, quantity: 1, reason: "Size or fit",
    });
    assert.equal(uncollectedCodReturn.status, 409, "COD returns must wait for confirmed cash collection");
    const codCollected = await adminRequest(`/api/v1/orders/admin/${order._id}/confirm-cod`, { method: "POST" });
    assert.equal(codCollected.status, 200);
    const duplicateCodCollected = await adminRequest(`/api/v1/orders/admin/${order._id}/confirm-cod`, { method: "POST" });
    assert.equal(duplicateCodCollected.status, 409);
    const wrongPhone = await customerRequest(`/api/v1/orders/${order._id}/returns`, {
      phone: "9876543219", itemIndex: 0, quantity: 1, reason: "Size or fit",
    });
    assert.equal(wrongPhone.status, 404);

    const excessiveQuantity = await customerRequest(`/api/v1/orders/${order._id}/returns`, {
      phone, itemIndex: 0, quantity: 3, reason: "Size or fit",
    });
    assert.equal(excessiveQuantity.status, 400);

    const partialQuantity = await customerRequest(`/api/v1/orders/${order._id}/returns`, {
      phone, itemIndex: 0, quantity: 1, reason: "Size or fit",
    });
    assert.equal(partialQuantity.status, 400, "one return request covers the complete order line");

    const invalidReason = await customerRequest(`/api/v1/orders/${order._id}/returns`, {
      phone, itemIndex: 0, quantity: 2, reason: "Refund me",
    });
    assert.equal(invalidReason.status, 400);

    const created = await customerRequest(`/api/v1/orders/${order._id}/returns`, {
      phone, itemIndex: 0, quantity: 2, reason: "Size or fit", note: "Please help with sizing.",
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.returnRequest.refundAmount, 998);
    const returnId = created.body.returnRequest.id;
    returnIds.push(returnId);

    const duplicate = await customerRequest(`/api/v1/orders/${order._id}/returns`, {
      phone, itemIndex: 0, quantity: 2, reason: "Damaged",
    });
    assert.equal(duplicate.status, 409);

    // Public return requests are throttled per client IP after ten attempts.
    const returnRateLimitKey = createRateLimitKey("order-return", "198.51.100.17");
    const allowedTenthReturnAttempt = await customerRequest(`/api/v1/orders/${order._id}/returns`, {
      phone, itemIndex: 0, quantity: 2, reason: "Invalid reason",
    });
    assert.equal(allowedTenthReturnAttempt.status, 400, "the tenth request should still reach input validation");
    const blockedEleventhReturnAttempt = await customerRequest(`/api/v1/orders/${order._id}/returns`, {
      phone, itemIndex: 0, quantity: 2, reason: "Invalid reason",
    });
    assert.equal(blockedEleventhReturnAttempt.status, 429);
    const returnRetryAfter = Number((await fetch(`${baseUrl}/api/v1/orders/${order._id}/returns`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.17" },
      body: JSON.stringify({ phone, itemIndex: 0, quantity: 2, reason: "Invalid reason" }),
    })).headers.get("retry-after"));
    assert.ok(Number.isInteger(returnRetryAfter) && returnRetryAfter > 0);

    // Simultaneous requests for one order line must not create duplicate return records.
    await mongoose.connection.collection("seller_rate_limits").deleteOne({ key: returnRateLimitKey });
    await Order.updateOne({ _id: order._id }, { $push: { items: {
      productId: new mongoose.Types.ObjectId(),
      name: "Concurrent Return Test Shirt",
      price: 250,
      size: "L",
      quantity: 1,
    } } });
    const concurrentReturns = await Promise.all([1, 2].map(() => customerRequest(
      `/api/v1/orders/${order._id}/returns`,
      { phone, itemIndex: 1, quantity: 1, reason: "Damaged" }
    )));
    assert.deepEqual(
      concurrentReturns.map((result) => result.status).sort((a, b) => a - b),
      [201, 409],
      "the unique order-line index must reject a concurrent duplicate return"
    );
    const concurrentReturnId = concurrentReturns.find((result) => result.status === 201).body.returnRequest.id;
    returnIds.push(concurrentReturnId);

    const track = await fetch(`${baseUrl}/api/v1/orders/track/${order._id}?phone=${phone}`, { headers: { "x-forwarded-for": "198.51.100.17" } });
    const trackBody = await track.json();
    assert.equal(track.status, 200);
    assert.equal(trackBody.order.returnRequests.length, 2, "tracking should show both valid item-line return requests");
    assert.deepEqual(
      trackBody.order.returnRequests.map((request) => request.itemIndex).sort((a, b) => a - b),
      [0, 1]
    );
    assert.equal(trackBody.order.returnRequests[0].status, "Requested");
    assert.equal(trackBody.order.customer, undefined, "tracking must not expose delivery address or customer record");

    // Order tracking allows sixty requests per IP in the rolling window.
    const trackRateLimitKey = createRateLimitKey("order-track", "198.51.100.17");
    for (let attempt = 1; attempt < 60; attempt += 1) {
      const allowedTrack = await fetch(`${baseUrl}/api/v1/orders/track/${order._id}?phone=${phone}`, { headers: { "x-forwarded-for": "198.51.100.17" } });
      assert.equal(allowedTrack.status, 200, `tracking attempt ${attempt + 1} should be allowed`);
    }
    const blockedTrack = await fetch(`${baseUrl}/api/v1/orders/track/${order._id}?phone=${phone}`, { headers: { "x-forwarded-for": "198.51.100.17" } });
    assert.equal(blockedTrack.status, 429);
    const trackRetryAfter = Number(blockedTrack.headers.get("retry-after"));
    assert.ok(Number.isInteger(trackRetryAfter) && trackRetryAfter > 0);

    const queue = await adminRequest("/api/v1/orders/admin/returns");
    assert.equal(queue.status, 200);
    assert.equal(queue.body.count, 2, "admin queue should include both valid item-line return requests");

    const skipApproval = await adminRequest(`/api/v1/orders/admin/returns/${returnId}`, {
      method: "PATCH", body: JSON.stringify({ status: "Received", restockable: false }),
    });
    assert.equal(skipApproval.status, 409);

    const approved = await adminRequest(`/api/v1/orders/admin/returns/${returnId}`, {
      method: "PATCH", body: JSON.stringify({ status: "Approved", adminNote: "Return approved." }),
    });
    assert.equal(approved.status, 200);

    const receivedWithoutInspection = await adminRequest(`/api/v1/orders/admin/returns/${returnId}`, {
      method: "PATCH", body: JSON.stringify({ status: "Received" }),
    });
    assert.equal(receivedWithoutInspection.status, 400);

    const received = await adminRequest(`/api/v1/orders/admin/returns/${returnId}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "Received", restockable: false, adminNote: "Internal warehouse review", inspectionNote: "Item received; not suitable for resale." }),
    });
    assert.equal(received.status, 200);
    assert.equal(received.body.returnRequest.restockable, false);

    await mongoose.connection.collection("seller_rate_limits").deleteOne({ key: trackRateLimitKey });
    const customerTrackingAfterInspection = await fetch(`${baseUrl}/api/v1/orders/track/${order._id}?phone=${phone}`, { headers: { "x-forwarded-for": "198.51.100.17" } });
    const customerTrackingBody = await customerTrackingAfterInspection.json();
    assert.equal(customerTrackingAfterInspection.status, 200);
    const customerReturn = customerTrackingBody.order.returnRequests.find(
      (request) => String(request._id) === String(returnId)
    );
    assert.ok(customerReturn, "customer tracking should include the return request that was inspected");
    assert.equal(customerReturn.status, "Received");
    assert.equal(customerReturn.adminNote, undefined, "internal admin notes must not be exposed to customers");
    assert.equal(customerReturn.inspectionNote, undefined, "internal inspection notes must not be exposed to customers");
    assert.equal(customerReturn.restockable, undefined, "internal restockability decisions must not be exposed to customers");

    const refundWithoutReference = await adminRequest(`/api/v1/orders/admin/returns/${returnId}`, {
      method: "PATCH", body: JSON.stringify({ status: "Refunded" }),
    });
    assert.equal(refundWithoutReference.status, 400);

    const refunded = await adminRequest(`/api/v1/orders/admin/returns/${returnId}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "Refunded", externalRefundReference: `UTR-RETURN-${suffix}` }),
    });
    assert.equal(refunded.status, 200);
    assert.ok(refunded.body.returnRequest.refundedAt);
    assert.equal(refunded.body.returnRequest.refundAmount, 998);

    const duplicateRefund = await adminRequest(`/api/v1/orders/admin/returns/${returnId}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "Refunded", externalRefundReference: "UTR-SECOND" }),
    });
    assert.equal(duplicateRefund.status, 409);

    const saved = await ReturnRequest.findById(returnId).lean();
    assert.equal(saved.refundAmountPaise, 99800);
    assert.equal(saved.externalRefundReference, `UTR-RETURN-${suffix}`);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      if (returnIds.length) await ReturnRequest.deleteMany({ _id: { $in: returnIds } });
      if (orderIds.length) await Order.deleteMany({ _id: { $in: orderIds } });
      await mongoose.connection.collection("seller_rate_limits").deleteMany({
        key: { $in: [
          createRateLimitKey("order-return", "::ffff:127.0.0.1"),
          createRateLimitKey("order-track", "::ffff:127.0.0.1"),
        ] },
      });
      await mongoose.disconnect();
    }
    if (previousSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = previousSecret;
  }
});
