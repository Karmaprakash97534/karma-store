const crypto = require("crypto");
const express = require("express");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const PaymentIntent = require("../models/PaymentIntent");
const Product = require("../models/Product");
const {
  verifyCheckoutSignature,
  verifyWebhookSignature,
} = require("../utils/razorpay");

const router = express.Router();
const RAZORPAY_API = "https://api.razorpay.com/v1";

function getCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return null;
  if (keyId.startsWith("rzp_live_") && process.env.RAZORPAY_LIVE_ENABLED !== "true") {
    return null;
  }
  return { keyId, keySecret };
}

function getCustomer(body) {
  const customer = {
    name: String(body.customerName || "").trim(),
    phone: String(body.phone || "").trim(),
    address: String(body.shippingAddress || "").trim(),
    city: String(body.city || "").trim(),
    state: String(body.state || "").trim(),
    pincode: String(body.pincode || "").trim(),
  };
  if (
    !customer.name || customer.name.length > 120 ||
    !customer.address || customer.address.length > 300 ||
    !customer.city || customer.city.length > 100 ||
    !customer.state || customer.state.length > 100 ||
    !/^[6-9]\d{9}$/.test(customer.phone) ||
    !/^\d{6}$/.test(customer.pincode)
  ) return null;
  return customer;
}

async function getCheckoutSnapshot(body) {
  const customer = getCustomer(body);
  const items = body.items;
  if (!customer || !Array.isArray(items) || items.length === 0 || items.length > 50) {
    return { error: "Customer aur cart details check karke dobara try karein.", status: 400 };
  }

  const quantities = new Map();
  for (const item of items) {
    if (
      !item || typeof item !== "object" ||
      !mongoose.isValidObjectId(item.productId) ||
      !Number.isInteger(item.quantity) || item.quantity < 1 ||
      typeof item.size !== "string" || !item.size.trim()
    ) return { error: "Cart mein kisi product ki details galat hain.", status: 400 };
    const id = String(item.productId);
    quantities.set(id, (quantities.get(id) || 0) + item.quantity);
  }

  const products = await Product.find({
    _id: { $in: [...quantities.keys()] },
    active: true,
  });
  const byId = new Map(products.map((product) => [String(product._id), product]));
  if (byId.size !== quantities.size) {
    return { error: "Koi product available nahi hai. Cart refresh karein.", status: 409 };
  }

  for (const [id, quantity] of quantities) {
    if (byId.get(id).stock < quantity) {
      return { error: `${byId.get(id).name} ka required stock available nahi hai.`, status: 409 };
    }
  }

  const orderItems = [];
  for (const item of items) {
    const product = byId.get(String(item.productId));
    const size = item.size.trim();
    if (!product.sizes.includes(size)) {
      return { error: `${product.name} ke liye selected option available nahi hai.`, status: 400 };
    }
    orderItems.push({
      productId: product._id,
      name: product.name,
      image: product.image,
      price: Math.round(Number(product.price) * 100) / 100,
      size,
      quantity: item.quantity,
    });
  }

  const subtotal = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const shippingFee = subtotal >= 1999 ? 0 : 99;
  return {
    customer,
    items: orderItems,
    quantities,
    subtotal,
    shippingFee,
    total: subtotal + shippingFee,
  };
}

async function razorpayRequest(path, credentials, options = {}) {
  const response = await fetch(`${RAZORPAY_API}${path}`, {
    ...options,
    headers: {
      Authorization: `Basic ${Buffer.from(`${credentials.keyId}:${credentials.keySecret}`).toString("base64")}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = result.error?.description || "Payment provider request failed.";
    throw new Error(message);
  }
  return result;
}

async function refundPayment(intent, payment, credentials) {
  try {
    const refund = await razorpayRequest(
      `/payments/${encodeURIComponent(payment.id)}/refund`,
      credentials,
      {
        method: "POST",
        body: JSON.stringify({
          amount: payment.amount,
          notes: { reason: "Inventory unavailable after payment confirmation" },
        }),
      }
    );
    intent.status = "refunded";
    intent.refundId = refund.id;
    intent.paymentId = payment.id;
    intent.failureReason = "Inventory unavailable; refund initiated.";
    await intent.save();
    return { refunded: true };
  } catch (error) {
    intent.status = "failed";
    intent.paymentId = payment.id;
    intent.failureReason = "Payment captured but automatic refund failed.";
    await intent.save();
    console.error("Razorpay refund initiation failed:", error.message);
    return { refunded: false };
  }
}

async function finalizePayment(intent, payment, credentials) {
  if (
    payment.order_id !== intent.paymentOrderId ||
    payment.currency !== "INR" ||
    payment.amount !== Math.round(intent.total * 100) ||
    payment.status !== "captured"
  ) {
    return { error: "Payment amount ya status verify nahi ho saka.", status: 400 };
  }

  const existingOrder = await Order.findOne({ paymentId: payment.id }).lean();
  if (existingOrder) {
    await PaymentIntent.updateOne(
      { _id: intent._id },
      { $set: { status: "completed", orderId: existingOrder._id, paymentId: payment.id } }
    );
    return { order: existingOrder };
  }

  if (intent.status === "completed" && intent.paymentId === payment.id) {
    const existing = await Order.findById(intent.orderId).lean();
    if (existing) return { order: existing };
  }
  if (intent.status !== "pending") {
    return {
      error: intent.status === "refunded"
        ? "Stock available na hone par payment refund initiate kar diya gaya hai."
        : "Payment pehle hi process ho raha hai. Thodi der mein order status check karein.",
      status: 409,
    };
  }

  const claimed = await PaymentIntent.findOneAndUpdate(
    { _id: intent._id, status: "pending" },
    { $set: { status: "processing", paymentId: payment.id } },
    { new: true }
  );
  if (!claimed) {
    const latest = await PaymentIntent.findById(intent._id).lean();
    if (latest?.status === "completed") {
      const existing = await Order.findById(latest.orderId).lean();
      if (existing) return { order: existing };
    }
    return { error: "Payment already process ho raha hai. Dobara thodi der mein try karein.", status: 409 };
  }

  const decremented = [];
  let order;
  try {
    const quantities = new Map();
    for (const item of claimed.items) {
      const id = String(item.productId);
      quantities.set(id, (quantities.get(id) || 0) + item.quantity);
    }
    for (const [id, quantity] of quantities) {
      const result = await Product.updateOne(
        { _id: id, active: true, stock: { $gte: quantity } },
        { $inc: { stock: -quantity } }
      );
      if (result.modifiedCount !== 1) {
        for (const item of decremented) {
          await Product.updateOne({ _id: item.id }, { $inc: { stock: item.quantity } });
        }
        decremented.length = 0;
        const refund = await refundPayment(claimed, payment, credentials);
        return {
          error: refund.refunded
            ? "Product stock khatam ho gaya. Aapka payment refund initiate kar diya gaya hai."
            : "Payment captured hua, lekin stock available nahi tha aur automatic refund start nahi ho saka. Support se payment ID ke saath sampark karein.",
          status: 409,
        };
      }
      decremented.push({ id, quantity });
    }

    order = await Order.create({
      customer: claimed.customer,
      items: claimed.items,
      subtotal: claimed.subtotal,
      shippingFee: claimed.shippingFee,
      total: claimed.total,
      paymentMethod: "Razorpay",
      paymentStatus: "paid",
      paymentOrderId: claimed.paymentOrderId,
      paymentId: payment.id,
      status: "Confirmed",
    });
    claimed.status = "completed";
    claimed.orderId = order._id;
    await claimed.save();
    return { order };
  } catch (error) {
    if (order) {
      await PaymentIntent.updateOne(
        { _id: claimed._id },
        { $set: { status: "completed", orderId: order._id, paymentId: payment.id } }
      );
      return { order };
    }
    for (const item of decremented) {
      await Product.updateOne({ _id: item.id }, { $inc: { stock: item.quantity } });
    }
    claimed.status = "pending";
    claimed.paymentId = "";
    await claimed.save();
    throw error;
  }
}

router.post("/razorpay/order", async (req, res) => {
  const credentials = getCredentials();
  if (!credentials) {
    return res.status(503).json({
      success: false,
      message: "Online payment abhi configure nahi hai. COD select karein.",
    });
  }

  try {
    const snapshot = await getCheckoutSnapshot(req.body || {});
    if (snapshot.error) {
      return res.status(snapshot.status).json({ success: false, message: snapshot.error });
    }

    const gatewayOrder = await razorpayRequest("/orders", credentials, {
      method: "POST",
      body: JSON.stringify({
        amount: Math.round(snapshot.total * 100),
        currency: "INR",
        receipt: `ks_${crypto.randomUUID().replace(/-/g, "").slice(0, 30)}`,
      }),
    });
    await PaymentIntent.create({
      paymentOrderId: gatewayOrder.id,
      customer: snapshot.customer,
      items: snapshot.items,
      subtotal: snapshot.subtotal,
      shippingFee: snapshot.shippingFee,
      total: snapshot.total,
    });
    return res.status(201).json({
      success: true,
      keyId: credentials.keyId,
      orderId: gatewayOrder.id,
      amount: gatewayOrder.amount,
      currency: gatewayOrder.currency,
    });
  } catch (error) {
    console.error("Razorpay order creation error:", error.message);
    return res.status(502).json({
      success: false,
      message: "Payment checkout start nahi ho saka. COD try karein ya dobara koshish karein.",
    });
  }
});

router.post("/razorpay/verify", async (req, res) => {
  const credentials = getCredentials();
  if (!credentials) {
    return res.status(503).json({ success: false, message: "Online payment configure nahi hai." });
  }
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
  if (
    typeof orderId !== "string" || typeof paymentId !== "string" ||
    !verifyCheckoutSignature(orderId, paymentId, signature, credentials.keySecret)
  ) {
    return res.status(400).json({ success: false, message: "Payment signature verify nahi hua." });
  }

  try {
    const intent = await PaymentIntent.findOne({ paymentOrderId: orderId });
    if (!intent) return res.status(404).json({ success: false, message: "Payment checkout nahi mila." });
    const payment = await razorpayRequest(`/payments/${encodeURIComponent(paymentId)}`, credentials);
    const result = await finalizePayment(intent, payment, credentials);
    if (result.error) {
      return res.status(result.status).json({ success: false, message: result.error });
    }
    return res.json({
      success: true,
      message: "Payment successful. Order confirm ho gaya.",
      order: {
        id: result.order._id,
        status: result.order.status,
        total: result.order.total,
      },
    });
  } catch (error) {
    console.error("Razorpay payment verification error:", error.message);
    return res.status(502).json({
      success: false,
      message: "Payment verify nahi ho saka. Order status dobara check karein.",
    });
  }
});

router.post("/razorpay/webhook", async (req, res) => {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const signature = req.get("x-razorpay-signature");
  if (!webhookSecret || !verifyWebhookSignature(req.body, signature, webhookSecret)) {
    return res.status(400).json({ success: false, message: "Invalid payment webhook signature." });
  }

  try {
    const event = JSON.parse(req.body.toString("utf8"));
    if (event.event !== "payment.captured") return res.json({ success: true, ignored: true });

    const payment = event.payload?.payment?.entity;
    if (!payment?.order_id || !payment?.id) {
      return res.status(400).json({ success: false, message: "Invalid captured payment event." });
    }
    const intent = await PaymentIntent.findOne({ paymentOrderId: payment.order_id });
    if (!intent) return res.status(404).json({ success: false, message: "Payment checkout not found." });

    const credentials = getCredentials();
    if (!credentials) return res.status(503).json({ success: false, message: "Payment service is not configured." });
    const result = await finalizePayment(intent, payment, credentials);
    if (result.error && result.status !== 409) {
      return res.status(result.status).json({ success: false, message: result.error });
    }
    return res.json({ success: true });
  } catch (error) {
    console.error("Razorpay webhook processing error:", error.message);
    return res.status(500).json({ success: false, message: "Payment webhook processing failed." });
  }
});

module.exports = router;
