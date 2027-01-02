"use strict";

const crypto = require("crypto");
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Seller = require("../models/Seller");
const Order = require("../models/Order");
const PaymentAttempt = require("../models/PaymentAttempt");
const { createRazorpayOrder, fetchRazorpayOrdersByReceipt } = require("../utils/razorpayClient");
const { getRazorpayTestCredentials, verifyCheckoutSignature } = require("../utils/razorpaySecurity");
const { buildRestockOperations } = require("../utils/orderStock");
const { createRateLimitKey, consumeRateLimit } = require("../utils/sellerRateLimit");

const router = express.Router();
const ATTEMPT_TTL_MS = 30 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const CHECKOUT_RATE_LIMIT = 20;

async function allowCheckout(req, res) {
  const key = createRateLimitKey("razorpay-checkout", req.ip || req.socket.remoteAddress || "unknown");
  try {
    const result = await consumeRateLimit({ collection: mongoose.connection.collection("seller_rate_limits"), key, limit: CHECKOUT_RATE_LIMIT, windowMs: RATE_LIMIT_WINDOW_MS });
    if (!result.allowed) {
      res.set("Retry-After", String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
      res.status(429).json({ success: false, message: "Too many online checkout attempts. Please wait before trying again." });
      return false;
    }
    return true;
  } catch (error) {
    console.error("Razorpay checkout rate-limit storage error:", error.message);
    res.status(503).json({ success: false, message: "Checkout protection is temporarily unavailable." });
    return false;
  }
}

function fingerprintCheckout(body) {
  const items = body.items.map((item) => ({ productId: String(item.productId), quantity: item.quantity, size: item.size.trim() }))
    .sort((a, b) => a.productId.localeCompare(b.productId) || a.size.localeCompare(b.size));
  const normalized = {
    customerName: body.customerName.trim(), phone: body.phone.trim(),
    shippingAddress: body.shippingAddress.trim(), city: body.city.trim(),
    state: body.state.trim(), pincode: body.pincode.trim(), items,
  };
  return crypto.createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

function validateCustomer(body) {
  const fields = ["customerName", "phone", "shippingAddress", "city", "state", "pincode"];
  if (fields.some((field) => typeof body?.[field] !== "string" || !body[field].trim())) {
    return "Customer ki saari details bharna zaroori hai.";
  }
  if (!/^[6-9]\d{9}$/.test(body.phone.trim())) return "Sahi 10-digit Indian mobile number enter karein.";
  if (!/^\d{6}$/.test(body.pincode.trim())) return "Sahi 6-digit PIN code enter karein.";
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) return "Cart mein valid products add karein.";
  const totals = new Map();
  for (const item of body.items) {
    if (!item || typeof item !== "object" || Array.isArray(item) ||
        !mongoose.isValidObjectId(item.productId) ||
        !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20 ||
        typeof item.size !== "string" || !item.size.trim()) return "Cart mein kisi product ki details galat hain.";
    const id = String(item.productId);
    totals.set(id, (totals.get(id) || 0) + item.quantity);
  }
  return totals;
}

router.post("/orders", async (req, res) => {
  const idempotencyKey = String(req.get("Idempotency-Key") || "").trim();
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(idempotencyKey)) {
    return res.status(400).json({ success: false, message: "A valid Idempotency-Key header is required." });
  }
  let totals;
  try {
    totals = validateCustomer(req.body || {});
    if (typeof totals === "string") return res.status(400).json({ success: false, message: totals });
    if (!(await allowCheckout(req, res))) return;
    const requestFingerprint = fingerprintCheckout(req.body || {});
    const credentials = getRazorpayTestCredentials();
    if (!credentials) return res.status(503).json({ success: false, message: "Razorpay test credentials are not configured on the server." });
    const existing = await PaymentAttempt.findOne({ idempotencyKey }).lean();
    if (existing) {
      if (existing.requestFingerprint !== requestFingerprint) {
        return res.status(409).json({ success: false, message: "Idempotency-Key was already used for different checkout details. Generate a new key." });
      }
      const order = await Order.findById(existing.orderId).select("_id subtotal shippingFee total status paymentStatus").lean();
      if (!order) return res.status(409).json({ success: false, message: "The original checkout order could not be found. Contact support." });
      let recoveredOrderId = existing.razorpayOrderId;
      if (!recoveredOrderId && existing.failureCode === "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN") {
        const receipt = existing.razorpayReceipt;
        try {
          const matches = await fetchRazorpayOrdersByReceipt({ receipt, credentials });
          const exactMatches = matches.filter((item) =>
            item.id && item.id.startsWith("order_") &&
            item.receipt === receipt &&
            item.amount === existing.amountPaise &&
            item.currency === existing.currency &&
            item.notes?.paymentAttemptId === String(existing._id) &&
            item.notes?.karvioOrderId === String(existing.orderId)
          );
          if (exactMatches.length === 1 && matches.length === 1) {
            const recovered = await PaymentAttempt.findOneAndUpdate(
              { _id: existing._id, razorpayOrderId: null, failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN", status: "CREATED" },
              { $set: { razorpayOrderId: exactMatches[0].id }, $unset: { failureCode: 1 } },
              { new: true, runValidators: true }
            );
            if (recovered) {
              recoveredOrderId = recovered.razorpayOrderId;
            } else {
              // A concurrent retry may have won the conditional update. Reload only
              // a still-CREATED attempt with the same immutable order/amount/currency
              // context, and reuse its persisted provider order instead of returning
              // a misleading reconciliation-pending response.
              const concurrentRecovery = await PaymentAttempt.findOne({
                _id: existing._id,
                orderId: existing.orderId,
                amountPaise: existing.amountPaise,
                currency: existing.currency,
                status: "CREATED",
                razorpayOrderId: { $type: "string", $ne: "" },
              }).select("razorpayOrderId").lean();
              if (concurrentRecovery?.razorpayOrderId?.startsWith("order_")) {
                recoveredOrderId = concurrentRecovery.razorpayOrderId;
              }
            }
          }
          // Zero results can reflect provider visibility delay; multiple or non-matching
          // results require manual review. Never release stock based on an empty lookup.
        } catch (reconciliationError) {
          console.error("Razorpay order reconciliation deferred:", reconciliationError.message);
        }
      }
      if (!recoveredOrderId) {
        return res.status(202).json({
          success: true,
          code: "CHECKOUT_RECONCILIATION_PENDING",
          message: "Payment setup is still being reconciled. Inventory remains reserved; retry with the same checkout key.",
        });
      }
      const attemptExpired = !existing.expiresAt || new Date(existing.expiresAt).getTime() <= Date.now();
      const attemptPayable = ["CREATED", "AUTHORIZED"].includes(existing.status) &&
        !attemptExpired && order.status === "Pending" && order.paymentStatus === "PENDING";
      if (!attemptPayable) {
        return res.status(409).json({
          success: false,
          code: "CHECKOUT_ATTEMPT_NOT_PAYABLE",
          message: "This payment attempt is no longer payable. Refresh checkout and start a new payment only after checking your payment status.",
        });
      }
      return res.json({
        success: true,
        order: { id: order._id, subtotal: order.subtotal, shippingFee: order.shippingFee, total: order.total },
        payment: { provider: "razorpay", keyId: credentials.keyId, orderId: recoveredOrderId, amount: existing.amountPaise, currency: existing.currency, attemptId: existing._id, status: existing.status },
      });
    }

    const body = req.body;
    const session = await mongoose.startSession();
    let order;
    let attempt;
    try {
      await session.withTransaction(async () => {
        const productIds = [...totals.keys()];
        const products = await Product.find({ _id: { $in: productIds }, active: true }).session(session).lean();
        if (products.length !== productIds.length) {
          const error = new Error("Koi product available nahi hai. Cart refresh karein."); error.status = 400; throw error;
        }
        const productMap = new Map(products.map((p) => [String(p._id), p]));
        for (const [id, quantity] of totals) {
          const product = productMap.get(id);
          if (!product || product.stock < quantity) {
            const error = new Error(product ? product.name + " ka required stock available nahi hai." : "Product unavailable."); error.status = 409; throw error;
          }
        }
        const sellerIds = [...new Set(products.map((p) => p.sellerId).filter(Boolean).map(String))];
        const sellers = sellerIds.length
          ? await Seller.find({ _id: { $in: sellerIds }, status: "active" }).select("_id commissionRateBps").session(session).lean()
          : [];
        const commissions = new Map(sellers.map((s) => [String(s._id), s.commissionRateBps]));
        const activeSellerIds = new Set(sellers.map((s) => String(s._id)));
        const unavailable = products.find((p) => p.sellerId && !activeSellerIds.has(String(p.sellerId)));
        if (unavailable) { const error = new Error(unavailable.name + " is currently unavailable from its seller."); error.status = 409; throw error; }

        const orderItems = body.items.map((item) => {
          const product = productMap.get(String(item.productId));
          const size = item.size.trim();
          if (!Array.isArray(product.sizes) || !product.sizes.includes(size)) {
            const error = new Error(product.name + " ke liye selected size available nahi hai."); error.status = 400; throw error;
          }
          return {
            productId: product._id, sellerId: product.sellerId || null,
            commissionRateBps: product.sellerId ? (commissions.get(String(product.sellerId)) ?? null) : null,
            fulfillmentStatus: "Pending", name: product.name, image: product.image,
            price: product.price, size, quantity: item.quantity,
          };
        });
        const subtotal = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
        const shippingFee = subtotal >= 1999 ? 0 : 99;
        const total = subtotal + shippingFee;
        const amountPaise = Math.round(total * 100);
        if (!Number.isSafeInteger(amountPaise) || amountPaise < 100) { const error = new Error("Order amount is invalid."); error.status = 400; throw error; }

        for (const [id, quantity] of totals) {
          const updated = await Product.updateOne({ _id: id, active: true, stock: { $gte: quantity } }, { $inc: { stock: -quantity } }, { session });
          if (updated.modifiedCount !== 1) { const error = new Error("Stock badal gaya hai. Cart dobara check karein."); error.status = 409; throw error; }
        }
        const [createdOrder] = await Order.create([{
          customer: { name: body.customerName.trim(), phone: body.phone.trim(), address: body.shippingAddress.trim(), city: body.city.trim(), state: body.state.trim(), pincode: body.pincode.trim() },
          items: orderItems, subtotal, shippingFee, total, paymentMethod: "Razorpay", paymentStatus: "PENDING", status: "Pending",
        }], { session });
        const attemptId = new mongoose.Types.ObjectId();
        const razorpayReceipt = "kv-" + String(attemptId).slice(-24);
        const [createdAttempt] = await PaymentAttempt.create([{
          _id: attemptId,
          orderId: createdOrder._id, provider: "razorpay", status: "CREATED",
          amountPaise, currency: "INR", idempotencyKey, requestFingerprint,
          razorpayReceipt,
          expiresAt: new Date(Date.now() + ATTEMPT_TTL_MS),
        }], { session });
        order = createdOrder;
        attempt = createdAttempt;
      }, { readPreference: "primary", readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
    } finally {
      await session.endSession();
    }

    let providerOrder;
    try {
      providerOrder = await createRazorpayOrder({
        amountPaise: attempt.amountPaise,
        receipt: attempt.razorpayReceipt,
        notes: { karvioOrderId: String(order._id), paymentAttemptId: String(attempt._id) },
      });
    } catch (providerError) {
      // Only a confirmed provider 4xx rejection or a failure before dispatch is
      // safe to roll back. A timeout, 5xx, unreadable response or mismatch may
      // mean Razorpay created an order whose ID never reached this server.
      if (!providerError.definitiveRejection && !providerError.requestNotSent) {
        await PaymentAttempt.updateOne(
          { _id: attempt._id, status: "CREATED" },
          { $set: { failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN" } }
        );
        const outcomeError = new Error(
          "Razorpay order creation could not be confirmed. Inventory remains reserved; retry with the same checkout attempt or contact support."
        );
        outcomeError.status = 503;
        outcomeError.checkoutCode = "CHECKOUT_OUTCOME_UNKNOWN";
        throw outcomeError;
      }

      const rollbackSession = await mongoose.startSession();
      try {
        await rollbackSession.withTransaction(async () => {
          const currentOrder = await Order.findById(order._id).session(rollbackSession);
          if (currentOrder && currentOrder.status === "Pending" && currentOrder.paymentStatus === "PENDING") {
            const operations = buildRestockOperations(currentOrder.items);
            if (operations.length) await Product.bulkWrite(operations, { ordered: true, session: rollbackSession });
            currentOrder.status = "Cancelled";
            currentOrder.paymentStatus = "FAILED";
            await currentOrder.save({ session: rollbackSession });
          }
          await PaymentAttempt.updateOne(
            { _id: attempt._id, status: "CREATED" },
            { $set: { status: "FAILED", failureCode: "PROVIDER_ORDER_CREATION_FAILED" } },
            { session: rollbackSession }
          );
        });
      } finally {
        await rollbackSession.endSession();
      }
      const rejectedError = new Error("Razorpay rejected the order request. The stock reservation was released; start checkout again.");
      rejectedError.status = 503;
      rejectedError.checkoutCode = "CHECKOUT_ATTEMPT_NOT_PAYABLE";
      throw rejectedError;
    }
    const savedAttempt = await PaymentAttempt.findOneAndUpdate(
      { _id: attempt._id, status: "CREATED", razorpayOrderId: null },
      { $set: { razorpayOrderId: providerOrder.id } },
      { new: true, runValidators: true }
    );
    if (!savedAttempt) {
      return res.status(409).json({ success: false, message: "Payment attempt changed. Please contact support before retrying." });
    }
    return res.status(201).json({
      success: true,
      order: { id: order._id, subtotal: order.subtotal, shippingFee: order.shippingFee, total: order.total },
      payment: { provider: "razorpay", keyId: credentials.keyId, orderId: providerOrder.id, amount: providerOrder.amount, currency: providerOrder.currency, attemptId: savedAttempt._id, status: savedAttempt.status },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: "Checkout request already received. Retry with the same Idempotency-Key." });
    }
    if (error.status) return res.status(error.status).json({ success: false, ...(error.checkoutCode ? { code: error.checkoutCode } : {}), message: error.message });
    console.error("Razorpay checkout creation failed:", error.message);
    return res.status(503).json({ success: false, message: "Online payment setup is temporarily unavailable. Your payment has not been confirmed." });
  }
});

// Client signature is only one check: the provider payment is fetched server-side
// and amount, currency, order linkage and captured status are independently verified.
router.post("/verify", async (req, res) => {
  const { razorpay_order_id: providerOrderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
  if (![providerOrderId, paymentId, signature].every((v) => typeof v === "string" && v.trim())) {
    return res.status(400).json({ success: false, message: "Razorpay verification details are incomplete." });
  }
  try {
    const attempt = await PaymentAttempt.findOne({ razorpayOrderId: providerOrderId, provider: "razorpay" });
    if (!attempt) return res.status(404).json({ success: false, message: "Payment attempt not found." });

    // Always authenticate the callback, including retries after a successful
    // capture. Otherwise anyone who knows a Razorpay order ID could replay it
    // with an arbitrary payment ID and receive a false success response.
    const credentials = getRazorpayTestCredentials();
    if (!verifyCheckoutSignature({ orderId: providerOrderId, paymentId, signature, keySecret: credentials.keySecret })) {
      return res.status(400).json({ success: false, message: "Payment signature verification failed." });
    }
    if (attempt.status === "CAPTURED") {
      if (attempt.razorpayPaymentId !== paymentId) {
        return res.status(409).json({ success: false, message: "This payment attempt was already captured with a different payment reference." });
      }
      return res.json({ success: true, status: "CAPTURED", orderId: attempt.orderId });
    }
    // Even an expired attempt must be checked with the provider: a delayed capture
    // needs refund reconciliation instead of being silently left unrecorded.
    const response = await fetch("https://api.razorpay.com/v1/payments/" + encodeURIComponent(paymentId), {
      headers: { Authorization: "Basic " + Buffer.from(credentials.keyId + ":" + credentials.keySecret).toString("base64") },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return res.status(503).json({ success: false, message: "Payment provider verification is temporarily unavailable." });
    const payment = await response.json();
    if (payment.id !== paymentId || payment.order_id !== providerOrderId ||
        payment.amount !== attempt.amountPaise || payment.currency !== "INR" || payment.status !== "captured") {
      return res.status(409).json({ success: false, message: "Payment is not captured or its amount/order does not match. Order remains pending." });
    }

    const session = await mongoose.startSession();
    let verificationStatus = "CAPTURED";
    try {
      await session.withTransaction(async () => {
        const current = await PaymentAttempt.findById(attempt._id).session(session);
        if (!current) throw new Error("Payment attempt not found.");
        if (current.status === "CAPTURED") {
          verificationStatus = "CAPTURED";
          return;
        }
        if (current.status === "REFUND_PENDING") {
          verificationStatus = "REFUND_PENDING";
          return;
        }
        if (current.status === "REFUNDED") {
          verificationStatus = "REFUNDED";
          return;
        }

        // Only a live attempt for a still-pending order may confirm fulfilment.
        // A delayed capture after expiry/cancellation must be recorded for refund.
        const attemptExpired = !current.expiresAt || current.expiresAt.getTime() <= Date.now();
        const attemptPayable = ["CREATED", "AUTHORIZED"].includes(current.status) && !attemptExpired;
        const orderUpdate = attemptPayable
          ? await Order.updateOne(
              { _id: current.orderId, status: "Pending", paymentStatus: "PENDING" },
              { $set: { paymentStatus: "PAID", status: "Confirmed" } },
              { session }
            )
          : { matchedCount: 0 };

        current.razorpayPaymentId = paymentId;
        current.verifiedAt = new Date();
        current.capturedAt = new Date();
        if (orderUpdate.matchedCount !== 1) {
          current.status = "REFUND_PENDING";
          current.failureCode = "ORDER_NOT_PAYABLE_AFTER_CAPTURE";
          current.reconciliation = {
            status: "REQUIRED",
            reason: "CAPTURE_AFTER_TERMINAL_ATTEMPT",
            providerPaymentId: paymentId,
            detectedAt: current.capturedAt,
          };
          await current.save({ session });
          await Order.updateOne(
            { _id: current.orderId, paymentStatus: { $in: ["PENDING", "FAILED"] } },
            { $set: { paymentStatus: "REFUND_PENDING" } },
            { session }
          );
          verificationStatus = "REFUND_PENDING";
          return;
        }

        current.status = "CAPTURED";
        await current.save({ session });
      }, { readPreference: "primary", readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
    } finally {
      await session.endSession();
    }
    if (verificationStatus === "REFUND_PENDING") {
      return res.status(202).json({
        success: true,
        status: "REFUND_PENDING",
        orderId: attempt.orderId,
        message: "Payment was captured after the order became unavailable. It has been flagged for refund review; the order was not confirmed.",
      });
    }
    if (verificationStatus === "REFUNDED") {
      return res.status(200).json({ success: true, status: "REFUNDED", orderId: attempt.orderId });
    }
    return res.json({ success: true, status: "CAPTURED", orderId: attempt.orderId });
  } catch (error) {
    console.error("Razorpay verification failed:", error.message);
    return res.status(503).json({ success: false, message: "Payment verification could not be completed. The order remains unconfirmed until verified." });
  }
});

module.exports = router;
