"use strict";

const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Order = require("../models/Order");
const PaymentAttempt = require("../models/PaymentAttempt");
const Seller = require("../models/Seller");
const { buildRestockOperations } = require("../utils/orderStock");
const { createRateLimitKey, consumeRateLimit } = require("../utils/sellerRateLimit");
const { createRazorpayOrder } = require("../utils/razorpayClient");
const { canReuseCheckoutAttempt } = require("../utils/paymentState");

const router = express.Router();
const RATE_LIMIT = 10;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const ATTEMPT_TTL_MS = 15 * 60 * 1000;

function validateCheckout(body) {
  const {
    customerName, phone, shippingAddress, city, state, pincode, items,
    idempotencyKey,
  } = body || {};
  if (
    typeof customerName !== "string" || !customerName.trim() || customerName.trim().length > 120 ||
    typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone.trim()) ||
    typeof shippingAddress !== "string" || !shippingAddress.trim() || shippingAddress.trim().length > 300 ||
    typeof city !== "string" || !city.trim() || city.trim().length > 100 ||
    typeof state !== "string" || !state.trim() || state.trim().length > 100 ||
    typeof pincode !== "string" || !/^\d{6}$/.test(pincode.trim()) ||
    typeof idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey) ||
    !Array.isArray(items) || items.length < 1 || items.length > 50
  ) return "Customer details, idempotency key or cart are invalid.";

  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item) ||
        !mongoose.isValidObjectId(item.productId) ||
        !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000 ||
        typeof item.size !== "string" || !item.size.trim() || item.size.trim().length > 40) {
      return "Cart contains an invalid product, quantity or size.";
    }
  }
  return null;
}

async function reserveCheckout({ body, idempotencyKey }) {
  const stockTotals = new Map();
  for (const item of body.items) {
    const id = String(item.productId);
    stockTotals.set(id, (stockTotals.get(id) || 0) + item.quantity);
  }
  const session = await mongoose.startSession();
  let order;
  let attempt;
  try {
    await session.withTransaction(async () => {
      const products = await Product.find({
        _id: { $in: [...stockTotals.keys()] },
        active: true,
      }).session(session).lean();
      if (products.length !== stockTotals.size) {
        const error = new Error("One or more products are unavailable.");
        error.statusCode = 400;
        throw error;
      }
      const productMap = new Map(products.map((p) => [String(p._id), p]));
      for (const [id, quantity] of stockTotals) {
        const product = productMap.get(id);
        if (product.stock < quantity) {
          const error = new Error(`Insufficient stock for ${product.name}.`);
          error.statusCode = 409;
          throw error;
        }
      }
      const sellerIds = [...new Set(products.map((p) => p.sellerId).filter(Boolean).map(String))];
      const sellers = sellerIds.length
        ? await Seller.find({ _id: { $in: sellerIds }, status: "active" })
            .select("_id commissionRateBps").session(session).lean()
        : [];
      const activeSellerIds = new Set(sellers.map((s) => String(s._id)));
      const unavailable = products.find((p) => p.sellerId && !activeSellerIds.has(String(p.sellerId)));
      if (unavailable) {
        const error = new Error(`${unavailable.name} is unavailable from its seller.`);
        error.statusCode = 409;
        throw error;
      }
      const commissionMap = new Map(sellers.map((s) => [String(s._id), s.commissionRateBps]));
      const orderItems = body.items.map((item) => {
        const product = productMap.get(String(item.productId));
        const size = item.size.trim();
        if (!Array.isArray(product.sizes) || !product.sizes.includes(size)) {
          const error = new Error(`Selected size is unavailable for ${product.name}.`);
          error.statusCode = 400;
          throw error;
        }
        return {
          productId: product._id,
          sellerId: product.sellerId || null,
          commissionRateBps: product.sellerId ? (commissionMap.get(String(product.sellerId)) ?? null) : null,
          fulfillmentStatus: "Pending",
          name: product.name,
          image: product.image,
          price: product.price,
          size,
          quantity: item.quantity,
        };
      });
      const subtotal = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
      const shippingFee = subtotal >= 1999 ? 0 : 99;
      const total = subtotal + shippingFee;
      const amountPaise = Math.round(total * 100);
      if (!Number.isSafeInteger(amountPaise) || amountPaise < 1) {
        const error = new Error("Calculated payment amount is invalid.");
        error.statusCode = 400;
        throw error;
      }
      for (const [id, quantity] of stockTotals) {
        const updated = await Product.updateOne(
          { _id: id, active: true, stock: { $gte: quantity } },
          { $inc: { stock: -quantity } },
          { session }
        );
        if (updated.modifiedCount !== 1) {
          const error = new Error("Stock changed during checkout. Please refresh your cart.");
          error.statusCode = 409;
          throw error;
        }
      }
      const [createdOrder] = await Order.create([{
        customer: {
          name: body.customerName.trim(),
          phone: body.phone.trim(),
          address: body.shippingAddress.trim(),
          city: body.city.trim(),
          state: body.state.trim(),
          pincode: body.pincode.trim(),
        },
        items: orderItems,
        subtotal,
        shippingFee,
        total,
        paymentMethod: "Razorpay",
        paymentStatus: "PENDING",
        status: "Pending",
        stockState: "reserved",
      }], { session });
      order = createdOrder;
      const paymentAttemptId = new mongoose.Types.ObjectId();
      const razorpayReceipt = `kv-${String(paymentAttemptId)}`;
      const [createdAttempt] = await PaymentAttempt.create([{
        _id: paymentAttemptId,
        orderId: order._id,
        razorpayReceipt,
        amountPaise,
        currency: "INR",
        idempotencyKey,
        expiresAt: new Date(Date.now() + ATTEMPT_TTL_MS),
        status: "CREATED",
      }], { session });
      attempt = createdAttempt;
    }, {
      readPreference: "primary",
      readConcern: { level: "snapshot" },
      writeConcern: { w: "majority" },
    });
    return { order, attempt };
  } finally {
    await session.endSession();
  }
}

async function linkProviderOrder({ attemptId, orderId, providerOrderId }) {
  const session = await mongoose.startSession();
  let checkoutAvailable = false;
  try {
    await session.withTransaction(async () => {
      // Write the order in the same transaction as the payment-attempt link.
      // This serializes the link against admin cancellation, which also writes
      // the order, so a cancellation committed first cannot expose a payable
      // Razorpay checkout for an already-released reservation.
      const order = await Order.findOneAndUpdate(
        {
          _id: orderId,
          paymentMethod: "Razorpay",
          status: "Pending",
          paymentStatus: "PENDING",
          stockState: "reserved",
        },
        { $set: { razorpayCheckoutLinkedAt: new Date() } },
        { new: true, session }
      );

      const attemptUpdate = {
        razorpayOrderId: providerOrderId,
        ...(order
          ? { failureCode: null }
          : {
              status: "CANCELLED",
              failureCode: "ORDER_CANCELLED_DURING_PROVIDER_CREATION",
            }),
      };
      const attempt = await PaymentAttempt.findOneAndUpdate(
        { _id: attemptId, orderId, status: "CREATED", razorpayOrderId: null },
        { $set: attemptUpdate },
        { new: true, runValidators: true, session }
      );
      if (!attempt) {
        const error = new Error("Payment attempt could not be linked after provider order creation.");
        error.code = "PAYMENT_ATTEMPT_LINK_CONFLICT";
        throw error;
      }
      checkoutAvailable = Boolean(order);
    }, {
      readPreference: "primary",
      readConcern: { level: "snapshot" },
      writeConcern: { w: "majority" },
    });
    return checkoutAvailable;
  } finally {
    await session.endSession();
  }
}

async function rollbackUninitialisedAttempt(attemptId, orderId) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      // Claim the reservation first. This conditional state transition is the
      // exactly-once gate for every stock increment below.
      const order = await Order.findOneAndUpdate(
        {
          _id: orderId,
          paymentMethod: "Razorpay",
          status: "Pending",
          paymentStatus: "PENDING",
          stockState: "reserved",
        },
        {
          $set: {
            status: "Cancelled",
            paymentStatus: "FAILED",
            stockState: "released",
          },
        },
        { new: true, session }
      );

      // A missing reservation means another rollback already released it (or
      // this order is no longer eligible). Treat retries as safe no-ops.
      if (!order) return;

      const attempt = await PaymentAttempt.findOneAndUpdate(
        { _id: attemptId, orderId, status: "CREATED", razorpayOrderId: null },
        { $set: { status: "FAILED", failureCode: "PROVIDER_ORDER_CREATION_FAILED" } },
        { new: true, session }
      );

      // Abort the transaction if the expected attempt cannot be claimed;
      // otherwise the order and inventory could diverge.
      if (!attempt) {
        const error = new Error("Payment attempt could not be claimed for rollback.");
        error.code = "PAYMENT_ATTEMPT_ROLLBACK_CONFLICT";
        throw error;
      }

      const operations = buildRestockOperations(order.items);
      if (operations.length) {
        await Product.bulkWrite(operations, { ordered: true, session });
      }
    }, { readPreference: "primary", readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
  } finally {
    await session.endSession();
  }
}

router.post("/orders", async (req, res) => {
  const validationError = validateCheckout(req.body);
  if (validationError) return res.status(400).json({ success: false, message: validationError });

  const key = createRateLimitKey("razorpay-checkout", req.ip || req.socket.remoteAddress || "unknown");
  try {
    const limit = await consumeRateLimit({
      collection: mongoose.connection.collection("seller_rate_limits"),
      key,
      limit: RATE_LIMIT,
      windowMs: RATE_WINDOW_MS,
    });
    if (!limit.allowed) {
      res.set("Retry-After", String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))));
      return res.status(429).json({ success: false, message: "Too many payment attempts. Please try again later." });
    }
  } catch (error) {
    console.error("Razorpay checkout rate-limit error:", error.message);
    return res.status(503).json({ success: false, message: "Payment protection is temporarily unavailable." });
  }

  const idempotencyKey = req.body.idempotencyKey.trim();
  try {
    const existing = await PaymentAttempt.findOne({ idempotencyKey }).lean();
    if (existing) {
      if (canReuseCheckoutAttempt(existing)) {
        return res.status(200).json({
          success: true,
          reused: true,
          payment: {
            attemptId: String(existing._id),
            orderId: existing.razorpayOrderId,
            amount: existing.amountPaise,
            currency: existing.currency,
            keyId: process.env.RAZORPAY_KEY_ID,
            expiresAt: existing.expiresAt,
          },
        });
      }
      if (existing.razorpayOrderId) {
        return res.status(409).json({
          success: false,
          reconciliationRequired: ["AUTHORIZED", "CAPTURED", "REFUND_PENDING"].includes(existing.status),
          message: "This payment attempt has expired or already progressed. Check its order status before starting another checkout.",
        });
      }
      return res.status(409).json({ success: false, message: "This payment attempt is already being processed. Please check order status before retrying." });
    }

    const { order, attempt } = await reserveCheckout({ body: req.body, idempotencyKey });
    let providerOrder;
    try {
      providerOrder = await createRazorpayOrder({
        amountPaise: attempt.amountPaise,
        receipt: attempt.razorpayReceipt,
        notes: { orderId: String(order._id), paymentAttemptId: String(attempt._id) },
      });
    } catch (error) {
      if (error.outcomeUnknown !== true) {
        await rollbackUninitialisedAttempt(attempt._id, order._id);
      } else {
        await PaymentAttempt.updateOne(
          { _id: attempt._id, status: "CREATED", razorpayOrderId: null },
          { $set: { failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN" } }
        );
      }
      console.error("Razorpay provider order creation failed:", error.message);
      return res.status(503).json({
        success: false,
        reconciliationRequired: error.outcomeUnknown === true,
        message: error.outcomeUnknown === true
          ? "Payment provider response is uncertain. Your stock is reserved; do not retry with a new checkout. Please contact support for reconciliation."
          : "Payment service rejected the request. No payment was taken; please retry checkout.",
      });
    }

    let checkoutAvailable;
    try {
      checkoutAvailable = await linkProviderOrder({
        attemptId: attempt._id,
        orderId: order._id,
        providerOrderId: providerOrder.id,
      });
    } catch (linkError) {
      // Razorpay may already have created a payable provider order. If the
      // local link transaction fails, keep the reservation discoverable for
      // receipt-based reconciliation instead of allowing a fresh checkout.
      try {
        await PaymentAttempt.updateOne(
          { _id: attempt._id, status: "CREATED", razorpayOrderId: null },
          { $set: { failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN" } }
        );
      } catch (markerError) {
        console.error("Unable to persist Razorpay reconciliation marker:", markerError.message);
      }
      console.error("Razorpay provider order link failed:", linkError.message);
      return res.status(503).json({
        success: false,
        reconciliationRequired: true,
        message: "Payment setup is being reconciled. Do not retry with a new checkout or make another payment.",
      });
    }
    if (!checkoutAvailable) {
      return res.status(409).json({
        success: false,
        reconciliationRequired: true,
        message: "This order was cancelled while payment setup was in progress. Do not pay; any late capture will be reconciled.",
      });
    }
    const saved = await PaymentAttempt.findById(attempt._id).lean();
    if (!saved) {
      return res.status(503).json({ success: false, reconciliationRequired: true, message: "Payment attempt needs reconciliation. Please contact support before retrying." });
    }
    return res.status(201).json({
      success: true,
      payment: {
        attemptId: String(saved._id),
        orderId: providerOrder.id,
        amount: providerOrder.amount,
        currency: providerOrder.currency,
        keyId: process.env.RAZORPAY_KEY_ID,
        expiresAt: saved.expiresAt,
      },
      order: { id: String(order._id), subtotal: order.subtotal, shippingFee: order.shippingFee, total: order.total },
    });
  } catch (error) {
    if (error.code === 11000) {
      const existing = await PaymentAttempt.findOne({ idempotencyKey }).lean();
      if (existing && canReuseCheckoutAttempt(existing)) {
        return res.status(200).json({
          success: true,
          reused: true,
          payment: {
            attemptId: String(existing._id),
            orderId: existing.razorpayOrderId,
            amount: existing.amountPaise,
            currency: existing.currency,
            keyId: process.env.RAZORPAY_KEY_ID,
            expiresAt: existing.expiresAt,
          },
        });
      }
      if (existing?.razorpayOrderId) {
        return res.status(409).json({ success: false, reconciliationRequired: true, message: "Existing payment attempt is expired or already progressed; reconcile before retrying." });
      }
      return res.status(409).json({ success: false, message: "Payment attempt is already being processed." });
    }
    if (Number.isInteger(error.statusCode)) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    console.error("Razorpay checkout creation failed:", error.message);
    return res.status(500).json({ success: false, message: "Could not prepare the payment. Please retry safely." });
  }
});

router.validateCheckout = validateCheckout;
router.rollbackUninitialisedAttempt = rollbackUninitialisedAttempt;
router.linkProviderOrder = linkProviderOrder;
module.exports = router;
