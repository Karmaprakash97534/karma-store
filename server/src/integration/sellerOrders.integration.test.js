const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const SellerApplication = require("../models/SellerApplication");
const Seller = require("../models/Seller");
const Order = require("../models/Order");
const Product = require("../models/Product");
const SellerLedger = require("../models/SellerLedger");
const SellerCommissionPolicy = require("../models/SellerCommissionPolicy");
const SellerPayoutRequest = require("../models/SellerPayoutRequest");
const sellerRoutes = require("../routes/sellerRoutes");
const { signAccessToken } = require("../utils/sellerAuth");
const { signAdminToken } = require("../utils/adminAuth");

test("seller order inbox isolates mixed-seller orders and updates only owned fulfillment lines", async (t) => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB service");
  const previousSecret = process.env.SELLER_JWT_SECRET;
  const previousAdminSecret = process.env.ADMIN_JWT_SECRET;
  process.env.SELLER_JWT_SECRET = "karvio-ci-seller-secret-at-least-32-bytes-long";
  process.env.ADMIN_JWT_SECRET = "karvio-ci-admin-secret-at-least-32-bytes-long";

  const suffix = `${process.pid}-${Date.now()}`;
  const emails = [`seller-a-${suffix}@example.test`, `seller-b-${suffix}@example.test`];
  const applicationIds = [];
  const sellerIds = [];
  const orderIds = [];
  const productIds = [];
  const ledgerIds = [];
  const payoutIds = [];
  let server;

  try {
    await mongoose.connect(uri);
    await Promise.all([SellerApplication.init(), Seller.init(), Order.init(), Product.init(), SellerLedger.init(), SellerPayoutRequest.init(), SellerCommissionPolicy.init()]);

    for (let index = 0; index < 2; index += 1) {
      const application = await SellerApplication.create({
        businessName: `Seller ${index + 1} Shop`,
        ownerName: `Seller ${index + 1}`,
        email: emails[index],
        phone: index === 0 ? "9876543210" : "9876543211",
        businessAddress: "Hyderabad, Telangana",
      });
      applicationIds.push(application._id);
      const seller = await Seller.create({
        applicationId: application._id,
        businessName: application.businessName,
        ownerName: application.ownerName,
        email: application.email,
        phone: application.phone,
        status: "active",
        commissionRateBps: index === 0 ? 1050 : 500,
      });
      sellerIds.push(seller._id);
    }

    const order = await Order.create({
      customer: {
        name: "KARVIO Test Customer",
        phone: "9876543212",
        address: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [
        { productId: new mongoose.Types.ObjectId(), sellerId: sellerIds[0], commissionRateBps: 1050, name: "Seller A item", price: 100, size: "M", quantity: 1 },
        { productId: new mongoose.Types.ObjectId(), sellerId: sellerIds[1], commissionRateBps: 500, name: "Seller B item", price: 200, size: "L", quantity: 2 },
        { productId: new mongoose.Types.ObjectId(), sellerId: null, name: "Legacy item", price: 50, size: "One Size", quantity: 1 },
      ],
      subtotal: 350,
      shippingFee: 99,
      total: 449,
      paymentMethod: "COD",
    });
    orderIds.push(order._id);

    const sellerOnlyOrder = await Order.create({
      customer: {
        name: "Seller-only Delivery Test",
        phone: "9876543213",
        address: "Test Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [
        { productId: new mongoose.Types.ObjectId(), sellerId: sellerIds[0], commissionRateBps: 1050, name: "Seller-only item", price: 250, size: "M", quantity: 1 },
      ],
      subtotal: 250,
      shippingFee: 99,
      total: 349,
      paymentMethod: "COD",
    });
    orderIds.push(sellerOnlyOrder._id);

    const app = express();
    app.use(express.json());
    app.use("/api/v1/sellers", sellerRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    async function request(path, sellerId, options = {}) {
      const response = await fetch(baseUrl + path, {
        ...options,
        headers: {
          ...(options.body ? { "content-type": "application/json" } : {}),
          authorization: `Bearer ${signAccessToken(sellerId)}`,
          ...(options.headers || {}),
        },
      });
      return { status: response.status, body: await response.json() };
    }

    async function adminRequest(path, options = {}, authenticated = true) {
      const response = await fetch(baseUrl + path, {
        ...options,
        headers: {
          ...(options.body ? { "content-type": "application/json" } : {}),
          ...(authenticated ? { authorization: `Bearer ${signAdminToken()}` } : {}),
          ...(options.headers || {}),
        },
      });
      return { status: response.status, body: await response.json() };
    }

    const adminDenied = await adminRequest("/api/v1/sellers/admin/accounts", {}, false);
    assert.equal(adminDenied.status, 401);
    const adminAccounts = await adminRequest("/api/v1/sellers/admin/accounts");
    assert.equal(adminAccounts.status, 200);
    const visibleTestSellers = adminAccounts.body.sellers.filter((seller) => emails.includes(seller.email));
    assert.equal(visibleTestSellers.length, 2, "both sellers created by this test should be visible");
    assert.ok(adminAccounts.body.count >= 2, "admin account listing should include this test's sellers");

    const commissionSaved = await adminRequest(`/api/v1/sellers/admin/${sellerIds[0]}/commission`, {
      method: "PATCH",
      body: JSON.stringify({ commissionRatePercent: 12 }),
    });
    assert.equal(commissionSaved.status, 200);
    assert.equal(commissionSaved.body.seller.commissionRateBps, 1200);
    assert.equal(commissionSaved.body.policy.version, 1);
    assert.equal(commissionSaved.body.policy.commissionRateBps, 1200);

    const secondCommissionSaved = await adminRequest(`/api/v1/sellers/admin/${sellerIds[0]}/commission`, {
      method: "PATCH",
      body: JSON.stringify({ commissionRatePercent: 13, changeReason: "Annual seller policy review" }),
    });
    assert.equal(secondCommissionSaved.status, 200);
    assert.equal(secondCommissionSaved.body.policy.version, 2);
    assert.equal(secondCommissionSaved.body.policy.commissionRateBps, 1300);

    // A later change creates a new version and never rewrites earlier history.
    const restoredCommission = await adminRequest(`/api/v1/sellers/admin/${sellerIds[0]}/commission`, {
      method: "PATCH",
      body: JSON.stringify({ commissionRatePercent: 12, changeReason: "Restore test baseline" }),
    });
    assert.equal(restoredCommission.status, 200);
    assert.equal(restoredCommission.body.policy.version, 3);
    const policyHistory = await SellerCommissionPolicy.find({ sellerId: sellerIds[0] }).sort({ version: 1 }).lean();
    assert.deepEqual(policyHistory.map((policy) => [policy.version, policy.commissionRateBps]), [
      [1, 1200], [2, 1300], [3, 1200],
    ]);

    const invalidCommission = await adminRequest(`/api/v1/sellers/admin/${sellerIds[0]}/commission`, {
      method: "PATCH",
      body: JSON.stringify({ commissionRatePercent: 100.001 }),
    });
    assert.equal(invalidCommission.status, 400);

    const summaryResponse = await request("/api/v1/sellers/me/summary", sellerIds[0]);
    assert.equal(summaryResponse.status, 200);
    assert.equal(summaryResponse.body.summary.grossSales, 350);
    assert.equal(summaryResponse.body.summary.unitsSold, 2);
    assert.equal(summaryResponse.body.summary.activeOrders, 2);
    assert.equal(summaryResponse.body.summary.deliveredSales, 0);

    const sellerAProduct = await Product.create({
      name: "Seller A editable product",
      slug: `seller-a-editable-${suffix}`,
      category: "Fashion",
      price: 499,
      stock: 5,
      sellerId: sellerIds[0],
      active: true,
    });
    productIds.push(sellerAProduct._id);
    const sellerBProduct = await Product.create({
      name: "Seller B protected product",
      slug: `seller-b-protected-${suffix}`,
      category: "Fashion",
      price: 599,
      stock: 4,
      sellerId: sellerIds[1],
      active: true,
    });
    productIds.push(sellerBProduct._id);

    const editOwnProduct = await request(`/api/v1/sellers/me/products/${sellerAProduct._id}`, sellerIds[0], {
      method: "PATCH",
      body: JSON.stringify({ name: "Seller A updated product", category: "Fashion", price: 549, stock: 7, description: "Updated by owner", image: "", sizes: ["M", "L"] }),
    });
    assert.equal(editOwnProduct.status, 200);
    assert.equal(editOwnProduct.body.product.active, false);
    assert.equal(editOwnProduct.body.product.price, 549);

    const editOtherSellerProduct = await request(`/api/v1/sellers/me/products/${sellerBProduct._id}`, sellerIds[0], {
      method: "PATCH",
      body: JSON.stringify({ name: "Unauthorized edit", category: "Fashion", price: 1, stock: 1, description: "", image: "", sizes: ["One Size"] }),
    });
    assert.equal(editOtherSellerProduct.status, 404);

    const archiveOtherSellerProduct = await request(`/api/v1/sellers/me/products/${sellerBProduct._id}`, sellerIds[0], {
      method: "DELETE",
    });
    assert.equal(archiveOtherSellerProduct.status, 404, "seller A must not archive seller B's product");
    const sellerBProductAfterDeniedArchive = await Product.findById(sellerBProduct._id).lean();
    assert.equal(sellerBProductAfterDeniedArchive.active, true, "unauthorized archive must not change seller B's product");

    const sellerAOrders = await request("/api/v1/sellers/me/orders", sellerIds[0]);
    assert.equal(sellerAOrders.status, 200);
    assert.equal(sellerAOrders.body.count, 2, "seller A owns one line in the mixed order and the separate seller-only order");
    const sellerAMixedOrder = sellerAOrders.body.orders.find((entry) => String(entry._id) === String(order._id));
    assert.ok(sellerAMixedOrder, "seller A should see the mixed-seller order");
    assert.equal(sellerAMixedOrder.items.length, 1);
    assert.equal(sellerAMixedOrder.items[0].name, "Seller A item");

    const sellerBOrders = await request("/api/v1/sellers/me/orders", sellerIds[1]);
    assert.equal(sellerBOrders.status, 200);
    const sellerBMixedOrder = sellerBOrders.body.orders.find((entry) => String(entry._id) === String(order._id));
    assert.ok(sellerBMixedOrder, "seller B should see the mixed-seller order");
    assert.equal(sellerBMixedOrder.items.length, 1);
    assert.equal(sellerBMixedOrder.items[0].name, "Seller B item");

    // Two concurrent requests must not both advance the same seller-owned order line.
    const concurrentAdvances = await Promise.all([
      request(`/api/v1/sellers/me/orders/${order._id}/status`, sellerIds[0], {
        method: "PATCH",
        body: JSON.stringify({ status: "Processing" }),
      }),
      request(`/api/v1/sellers/me/orders/${order._id}/status`, sellerIds[0], {
        method: "PATCH",
        body: JSON.stringify({ status: "Processing" }),
      }),
    ]);
    assert.equal(concurrentAdvances.filter((result) => result.status === 200).length, 1);
    assert.equal(concurrentAdvances.filter((result) => result.status === 409).length, 1);

    const updated = await Order.findById(order._id).lean();
    assert.equal(updated.items[0].fulfillmentStatus, "Processing");
    assert.equal(updated.items[1].fulfillmentStatus, "Pending");
    assert.equal(updated.items[2].fulfillmentStatus, "Pending");

    const invalidTransition = await request(`/api/v1/sellers/me/orders/${order._id}/status`, sellerIds[0], {
      method: "PATCH",
      body: JSON.stringify({ status: "Delivered" }),
    });
    assert.equal(invalidTransition.status, 409);

    const shipped = await request(`/api/v1/sellers/me/orders/${order._id}/status`, sellerIds[0], {
      method: "PATCH",
      body: JSON.stringify({ status: "Shipped" }),
    });
    assert.equal(shipped.status, 200);
    const delivered = await request(`/api/v1/sellers/me/orders/${order._id}/status`, sellerIds[0], {
      method: "PATCH",
      body: JSON.stringify({ status: "Delivered" }),
    });
    assert.equal(delivered.status, 200);

    const prematureCodConfirm = await adminRequest(`/api/v1/sellers/admin/orders/${order._id}/confirm-cod`, { method: "POST" });
    assert.equal(prematureCodConfirm.status, 409, "COD collection must not be confirmed before all seller items are delivered");

    const sellerBProcessing = await request(`/api/v1/sellers/me/orders/${order._id}/status`, sellerIds[1], {
      method: "PATCH",
      body: JSON.stringify({ status: "Processing" }),
    });
    assert.equal(sellerBProcessing.status, 200);
    const sellerBShipped = await request(`/api/v1/sellers/me/orders/${order._id}/status`, sellerIds[1], {
      method: "PATCH",
      body: JSON.stringify({ status: "Shipped" }),
    });
    assert.equal(sellerBShipped.status, 200);
    const sellerBDelivered = await request(`/api/v1/sellers/me/orders/${order._id}/status`, sellerIds[1], {
      method: "PATCH",
      body: JSON.stringify({ status: "Delivered" }),
    });
    assert.equal(sellerBDelivered.status, 200);

    for (const status of ["Processing", "Shipped", "Delivered"]) {
      const fulfillment = await request(`/api/v1/sellers/me/orders/${sellerOnlyOrder._id}/status`, sellerIds[0], {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      assert.equal(fulfillment.status, 200);
    }
    const automaticallyDelivered = await Order.findById(sellerOnlyOrder._id).lean();
    assert.equal(automaticallyDelivered.status, "Delivered");
    assert.ok(automaticallyDelivered.deliveredAt instanceof Date, "seller-only order should record delivery time");

    const pendingGlobalDelivery = await adminRequest(`/api/v1/sellers/admin/orders/${order._id}/confirm-cod`, { method: "POST" });
    assert.equal(pendingGlobalDelivery.status, 409, "global order must also be marked delivered");
    await Order.updateOne({ _id: order._id }, { $set: { status: "Delivered" } });

    const codConfirmed = await adminRequest(`/api/v1/sellers/admin/orders/${order._id}/confirm-cod`, { method: "POST" });
    assert.equal(codConfirmed.status, 200);
    assert.equal(codConfirmed.body.entries.length, 2);
    const duplicateCodConfirm = await adminRequest(`/api/v1/sellers/admin/orders/${order._id}/confirm-cod`, { method: "POST" });
    assert.equal(duplicateCodConfirm.status, 409);

    const walletA = await request("/api/v1/sellers/me/wallet", sellerIds[0]);
    assert.equal(walletA.status, 200);
    assert.equal(walletA.body.wallet.credited, 89.5);
    assert.equal(walletA.body.wallet.available, 89.5);
    assert.equal(walletA.body.ledger[0].order, undefined, "seller wallet must not expose full customer order data");
    const walletB = await request("/api/v1/sellers/me/wallet", sellerIds[1]);
    assert.equal(walletB.body.wallet.credited, 380);

    const excessivePayout = await request("/api/v1/sellers/me/payouts", sellerIds[0], {
      method: "POST",
      body: JSON.stringify({ amount: 100 }),
    });
    assert.equal(excessivePayout.status, 409);

    const concurrentPayoutResults = await Promise.all([60, 60].map((value) => request("/api/v1/sellers/me/payouts", sellerIds[0], {
      method: "POST",
      body: JSON.stringify({ amount: value, sellerNote: "Concurrent payout test" }),
    })));
    assert.equal(concurrentPayoutResults.filter((result) => result.status === 201).length, 1);
    assert.equal(concurrentPayoutResults.filter((result) => result.status === 409).length, 1);
    const payoutRequest = concurrentPayoutResults.find((result) => result.status === 201);
    payoutIds.push(payoutRequest.body.payout._id);
    const reservedWallet = await request("/api/v1/sellers/me/wallet", sellerIds[0]);
    assert.equal(reservedWallet.body.wallet.available, 29.5);
    assert.equal(reservedWallet.body.wallet.reservedForPayouts, 60);

    const payoutWithoutReference = await adminRequest(`/api/v1/sellers/admin/payouts/${payoutRequest.body.payout._id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "Paid" }),
    });
    assert.equal(payoutWithoutReference.status, 400);
    const payoutApproved = await adminRequest(`/api/v1/sellers/admin/payouts/${payoutRequest.body.payout._id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "Approved", adminNote: "Reviewed" }),
    });
    assert.equal(payoutApproved.status, 200);
    const payoutPaid = await adminRequest(`/api/v1/sellers/admin/payouts/${payoutRequest.body.payout._id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "Paid", paymentReference: "UTR-KARVIO-TEST-001" }),
    });
    assert.equal(payoutPaid.status, 200);
    const paidWallet = await request("/api/v1/sellers/me/wallet", sellerIds[0]);
    assert.equal(paidWallet.body.wallet.available, 29.5);
    assert.equal(paidWallet.body.wallet.paidOut, 60);

    const rejectedPayout = await request("/api/v1/sellers/me/payouts", sellerIds[0], {
      method: "POST",
      body: JSON.stringify({ amount: 5 }),
    });
    assert.equal(rejectedPayout.status, 201);
    payoutIds.push(rejectedPayout.body.payout._id);
    const rejectResult = await adminRequest(`/api/v1/sellers/admin/payouts/${rejectedPayout.body.payout._id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "Rejected", adminNote: "Bank details verification required" }),
    });
    assert.equal(rejectResult.status, 200);
    const afterRejectWallet = await request("/api/v1/sellers/me/wallet", sellerIds[0]);
    assert.equal(afterRejectWallet.body.wallet.available, 29.5);
    assert.equal(afterRejectWallet.body.wallet.reservedForPayouts, 60);

    const ledgerRows = await SellerLedger.find({ orderId: order._id }).lean();
    assert.equal(ledgerRows.length, 2);
    ledgerIds.push(...ledgerRows.map((row) => row._id));

    const deliveredSummary = await request("/api/v1/sellers/me/summary", sellerIds[0]);
    assert.equal(deliveredSummary.status, 200);
    assert.equal(deliveredSummary.body.summary.deliveredSales, 350);
    assert.equal(deliveredSummary.body.summary.commissionRatePercent, 12);
    assert.equal(deliveredSummary.body.summary.estimatedCommission, 36.75);
    assert.equal(deliveredSummary.body.summary.estimatedAfterCommission, 313.25);

    const notOwned = await Order.create({
      customer: {
        name: "Other Customer",
        phone: "9876543213",
        address: "Other Street",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500002",
      },
      items: [{ productId: new mongoose.Types.ObjectId(), sellerId: sellerIds[1], name: "Only B item", price: 80, size: "S", quantity: 1 }],
      subtotal: 80,
      shippingFee: 99,
      total: 179,
      paymentMethod: "COD",
    });
    orderIds.push(notOwned._id);
    const denied = await request(`/api/v1/sellers/me/orders/${notOwned._id}/status`, sellerIds[0], {
      method: "PATCH",
      body: JSON.stringify({ status: "Processing" }),
    });
    assert.equal(denied.status, 404);

    // Suspending a seller must revoke API access immediately, even when the
    // seller still presents a cryptographically valid, unexpired access token.
    await Seller.updateOne({ _id: sellerIds[0] }, { $set: { status: "suspended" } });
    const suspendedSellerAccess = await request("/api/v1/sellers/me/orders", sellerIds[0]);
    assert.equal(suspendedSellerAccess.status, 401);
    assert.equal(suspendedSellerAccess.body.message, "Seller account is not active.");
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      if (orderIds.length) await Order.deleteMany({ _id: { $in: orderIds } });
      if (productIds.length) await Product.deleteMany({ _id: { $in: productIds } });
      if (orderIds.length) await SellerLedger.deleteMany({ orderId: { $in: orderIds } });
      if (payoutIds.length) await SellerPayoutRequest.deleteMany({ _id: { $in: payoutIds } });
      if (sellerIds.length) await SellerCommissionPolicy.deleteMany({ sellerId: { $in: sellerIds } });
      if (sellerIds.length) await Seller.deleteMany({ _id: { $in: sellerIds } });
      if (applicationIds.length) await SellerApplication.deleteMany({ _id: { $in: applicationIds } });
      await mongoose.disconnect();
    }
    if (previousSecret === undefined) delete process.env.SELLER_JWT_SECRET;
    else process.env.SELLER_JWT_SECRET = previousSecret;
    if (previousAdminSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = previousAdminSecret;
  }
});
