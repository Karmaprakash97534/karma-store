
const express = require("express");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Order = require("../models/Order");
const ReturnRequest = require("../models/ReturnRequest");
const Seller = require("../models/Seller");
const { buildRestockOperations } = require("../utils/orderStock");
const { canTransitionOrderStatus } = require("../utils/orderStatus");
const { createRateLimitKey, consumeRateLimit } = require("../utils/sellerRateLimit");

const router = express.Router();

const PUBLIC_ORDER_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const ORDER_TRACK_RATE_LIMIT = 60;
const ORDER_RETURN_RATE_LIMIT = 10;

async function checkPublicOrderRateLimit(req, res, bucket, limit, message) {
  const key = createRateLimitKey(bucket, req.ip || req.socket.remoteAddress || "unknown");
  try {
    const result = await consumeRateLimit({
      collection: mongoose.connection.collection("seller_rate_limits"),
      key,
      limit,
      windowMs: PUBLIC_ORDER_RATE_LIMIT_WINDOW_MS,
    });
    if (!result.allowed) {
      res.set("Retry-After", String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
      res.status(429).json({ success: false, message });
      return false;
    }
    return true;
  } catch (error) {
    console.error("Public order rate-limit storage error:", error.message);
    res.status(503).json({ success: false, message: "Order protection is temporarily unavailable. Please try again shortly." });
    return false;
  }
}
const CHECKOUT_RATE_LIMIT = 20;
const CHECKOUT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

async function checkCheckoutRateLimit(req, res) {
  const key = createRateLimitKey("checkout", req.ip || req.socket.remoteAddress || "unknown");
  try {
    const result = await consumeRateLimit({
      collection: mongoose.connection.collection("seller_rate_limits"),
      key,
      limit: CHECKOUT_RATE_LIMIT,
      windowMs: CHECKOUT_RATE_LIMIT_WINDOW_MS,
    });
    if (!result.allowed) {
      res.set("Retry-After", String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
      res.status(429).json({ success: false, message: "Too many checkout attempts. Please wait before trying again." });
      return false;
    }
    return true;
  } catch (error) {
    console.error("Checkout rate-limit storage error:", error.message);
    res.status(503).json({ success: false, message: "Checkout protection is temporarily unavailable. Please try again shortly." });
    return false;
  }
}

router.post("/", async (req, res) => {
  const {
    customerName,
    phone,
    shippingAddress,
    city,
    state,
    pincode,
    items,
  } = req.body || {};

  if (
    typeof customerName !== "string" || !customerName.trim() ||
    typeof phone !== "string" || !phone.trim() ||
    typeof shippingAddress !== "string" || !shippingAddress.trim() ||
    typeof city !== "string" || !city.trim() ||
    typeof state !== "string" || !state.trim() ||
    typeof pincode !== "string" || !pincode.trim()
  ) {
    return res.status(400).json({
      success: false,
      message: "Customer ki saari details bharna zaroori hai.",
    });
  }

  if (!/^[6-9]\d{9}$/.test(String(phone).trim())) {
    return res.status(400).json({
      success: false,
      message: "Sahi 10-digit Indian mobile number enter karein.",
    });
  }

  if (!/^\d{6}$/.test(String(pincode).trim())) {
    return res.status(400).json({
      success: false,
      message: "Sahi 6-digit PIN code enter karein.",
    });
  }

  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return res.status(400).json({
      success: false,
      message: "Cart mein valid products add karein.",
    });
  }

  const idempotencyKey = String(req.get("Idempotency-Key") || "").trim();
  if (idempotencyKey && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    return res.status(400).json({ success: false, message: "Checkout retry key invalid hai. Dobara checkout start karein." });
  }

  const stockTotals = new Map();
  for (const item of items) {
    if (
      !item || typeof item !== "object" || Array.isArray(item) ||
      !mongoose.isValidObjectId(item.productId) ||
      !Number.isInteger(item.quantity) || item.quantity < 1 ||
      typeof item.size !== "string" || !item.size.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Cart mein kisi product ki details galat hain.",
      });
    }
    const id = String(item.productId);
    stockTotals.set(id, (stockTotals.get(id) || 0) + item.quantity);
  }

  const idempotencyRequestHash = idempotencyKey
    ? crypto.createHash("sha256").update(JSON.stringify({
        customerName: customerName.trim(),
        phone: phone.trim(),
        shippingAddress: shippingAddress.trim(),
        city: city.trim(),
        state: state.trim(),
        pincode: pincode.trim(),
        items: items.map((item) => ({
          productId: String(item.productId),
          quantity: item.quantity,
          size: item.size.trim(),
        })),
      })).digest("hex")
    : null;

  if (idempotencyKey) {
    const previousOrder = await Order.findOne({ idempotencyKey }).lean();
    if (previousOrder) {
      if (previousOrder.idempotencyRequestHash !== idempotencyRequestHash) {
        return res.status(409).json({ success: false, message: "Checkout key pehle kisi different cart ke liye use ho chuki hai. Cart refresh karke retry karein." });
      }
      return res.status(200).json({
        success: true,
        idempotentReplay: true,
        message: "Yeh checkout request pehle hi process ho chuki hai.",
        order: {
          id: previousOrder._id,
          status: previousOrder.status,
          subtotal: previousOrder.subtotal,
          shippingFee: previousOrder.shippingFee,
          total: previousOrder.total,
        },
      });
    }
  }

  if (!(await checkCheckoutRateLimit(req, res))) return;

  const session = await mongoose.startSession();
  let order;
  try {
    await session.withTransaction(async () => {
      // All authoritative reads, stock writes, and order creation share one
      // snapshot/transaction. A failure at any point aborts every stock change.
      const productIds = [...stockTotals.keys()];
      const products = await Product.find({
        _id: { $in: productIds },
        active: true,
      }).session(session).lean();

      if (products.length !== productIds.length) {
        const error = new Error("Koi product available nahi hai. Cart refresh karein.");
        error.code = "CHECKOUT_PRODUCT_UNAVAILABLE";
        error.status = 400;
        throw error;
      }

      const productMap = new Map(products.map((product) => [String(product._id), product]));
      for (const [id, quantity] of stockTotals) {
        const product = productMap.get(id);
        if (product.stock < quantity) {
          const error = new Error(`${product.name} ka required stock available nahi hai.`);
          error.code = "CHECKOUT_STOCK_UNAVAILABLE";
          error.status = 409;
          throw error;
        }
      }

      const sellerIds = [...new Set(
        products.map((product) => product.sellerId).filter(Boolean).map((id) => String(id))
      )];
      const sellers = sellerIds.length
        ? await Seller.find({ _id: { $in: sellerIds }, status: "active" })
            .select("_id commissionRateBps").session(session).lean()
        : [];
      const activeSellerIds = new Set(sellers.map((seller) => String(seller._id)));
      const unavailableSellerProduct = products.find(
        (product) => product.sellerId && !activeSellerIds.has(String(product.sellerId))
      );
      if (unavailableSellerProduct) {
        const error = new Error(`${unavailableSellerProduct.name} is currently unavailable from its seller.`);
        error.code = "CHECKOUT_SELLER_UNAVAILABLE";
        error.status = 409;
        throw error;
      }
      const sellerCommissionMap = new Map(
        sellers.map((seller) => [String(seller._id), seller.commissionRateBps])
      );

      const orderItems = items.map((item) => {
        const product = productMap.get(String(item.productId));
        const size = item.size.trim();
        if (!product.sizes.includes(size)) {
          const error = new Error(`${product.name} ke liye selected size available nahi hai.`);
          error.code = "CHECKOUT_INVALID_SIZE";
          error.status = 400;
          throw error;
        }
        return {
          productId: product._id,
          sellerId: product.sellerId || null,
          commissionRateBps: product.sellerId
            ? (sellerCommissionMap.get(String(product.sellerId)) ?? null)
            : null,
          fulfillmentStatus: "Pending",
          name: product.name,
          image: product.image,
          price: product.price,
          size,
          quantity: item.quantity,
        };
      });

      const subtotal = orderItems.reduce(
        (sum, item) => sum + item.price * item.quantity,
        0
      );
      const shippingFee = subtotal >= 1999 ? 0 : 99;
      const total = subtotal + shippingFee;

      for (const [id, quantity] of stockTotals) {
        const result = await Product.updateOne(
          { _id: id, active: true, stock: { $gte: quantity } },
          { $inc: { stock: -quantity } },
          { session }
        );
        if (result.modifiedCount !== 1) {
          const error = new Error("Stock badal gaya hai. Cart dobara check karein.");
          error.code = "CHECKOUT_STOCK_CONFLICT";
          error.status = 409;
          throw error;
        }
      }

      const created = await Order.create([{
        customer: {
          name: customerName.trim(),
          phone: String(phone).trim(),
          address: shippingAddress.trim(),
          city: city.trim(),
          state: state.trim(),
          pincode: String(pincode).trim(),
        },
        items: orderItems,
        subtotal,
        shippingFee,
        total,
        paymentMethod: "COD",
        status: "Pending",
        ...(idempotencyKey ? { idempotencyKey, idempotencyRequestHash } : {}),
      }], { session });
      order = created[0];
    }, {
      readPreference: "primary",
      readConcern: { level: "snapshot" },
      writeConcern: { w: "majority" },
    });

    return res.status(201).json({
      success: true,
      message: "Order successfully place ho gaya!",
      order: {
        id: order._id,
        status: order.status,
        subtotal: order.subtotal,
        shippingFee: order.shippingFee,
        total: order.total,
      },
    });
  } catch (error) {
    // A concurrent request with the same key can lose a stock/write race
    // before the unique order index is reached. Re-check the durable order
    // record after every failed transaction so the retry converges on the
    // winner instead of returning a misleading stock-conflict response.
    if (idempotencyKey) {
      let existingOrder = null;
      try {
        existingOrder = await Order.findOne({ idempotencyKey }).lean();
      } catch (lookupError) {
        console.error("Checkout idempotency recovery lookup failed:", lookupError.message);
      }
      if (existingOrder) {
        if (existingOrder.idempotencyRequestHash !== idempotencyRequestHash) {
          return res.status(409).json({ success: false, message: "Checkout key pehle kisi different cart ke liye use ho chuki hai." });
        }
        return res.status(200).json({
          success: true,
          idempotentReplay: true,
          message: "Yeh checkout request pehle hi process ho chuki hai.",
          order: {
            id: existingOrder._id,
            status: existingOrder.status,
            subtotal: existingOrder.subtotal,
            shippingFee: existingOrder.shippingFee,
            total: existingOrder.total,
          },
        });
      }
    }
    if (error.status) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    console.error("Order creation transaction error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Order save nahi ho saka. Stock safe rakha gaya hai; dobara try karein.",
    });
  } finally {
    await session.endSession();
  }
});

const requireAdmin = require("../middleware/requireAdmin");


// Customer order tracking: order ID + checkout mobile number are required.
// Only shipment details are returned; private delivery address is never exposed.
router.get("/track/:id", async (req, res) => {
  if (!await checkPublicOrderRateLimit(req, res, "order-track", ORDER_TRACK_RATE_LIMIT, "Too many order tracking attempts. Please wait before trying again.")) return;
  try {
    const { id } = req.params;
    const phone = String(req.query.phone || "").trim();

    if (!mongoose.isValidObjectId(id) || !/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({
        success: false,
        message: "Valid order ID aur 10-digit mobile number enter karein.",
      });
    }

    const order = await Order.findOne({
      _id: id,
      "customer.phone": phone,
    })
      .select("_id createdAt deliveredAt status items subtotal shippingFee total paymentMethod codCollectedAt")
      .lean();

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order nahi mila. Order ID aur mobile number check karein.",
      });
    }

    const returnRequests = await ReturnRequest.find({ orderId: order._id })
      .select("_id itemIndex requestedQuantity reason status createdAt adminNote inspectionNote restockable refundedAt")
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ success: true, order: { ...order, returnRequests } });
  } catch (error) {
    console.error("Order tracking error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Order status abhi check nahi ho pa raha. Dobara try karein.",
    });
  }
});

// Customer can request a return only after the complete order is delivered.
// Order ID + checkout phone are required; no delivery address or other customer data is returned.
router.post("/:id/returns", async (req, res) => {
  if (!await checkPublicOrderRateLimit(req, res, "order-return", ORDER_RETURN_RATE_LIMIT, "Too many return requests. Please wait before trying again.")) return;
  try {
    const { id } = req.params;
    const phone = String(req.body?.phone || "").trim();
    const itemIndex = Number(req.body?.itemIndex);
    const quantity = Number(req.body?.quantity);
    const reason = String(req.body?.reason || "");
    const note = String(req.body?.note || "").trim();

    if (!mongoose.isValidObjectId(id) || !/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({ success: false, message: "Valid order ID aur checkout mobile number required hai." });
    }
    if (!Number.isInteger(itemIndex) || itemIndex < 0 || !Number.isInteger(quantity) || quantity < 1) {
      return res.status(400).json({ success: false, message: "Valid product aur return quantity select karein." });
    }
    const allowedReasons = ["Damaged", "Wrong item", "Size or fit", "Not as described", "Other"];
    if (!allowedReasons.includes(reason) || note.length > 500) {
      return res.status(400).json({ success: false, message: "Return reason valid nahi hai." });
    }

    const order = await Order.findOne({ _id: id, "customer.phone": phone }).lean();
    if (!order) return res.status(404).json({ success: false, message: "Order nahi mila. Details check karein." });
    if (order.status !== "Delivered") {
      return res.status(409).json({ success: false, message: "Return request sirf Delivered order ke liye submit ho sakti hai." });
    }
    if (!order.deliveredAt || Date.now() > new Date(order.deliveredAt).getTime() + 7 * 24 * 60 * 60 * 1000) {
      return res.status(409).json({ success: false, message: "Return window 7 days hai aur delivery date se calculate hoti hai. Return period expire ho chuka hai ya delivery date available nahi hai." });
    }
    if (order.paymentMethod === "COD" && !order.codCollectedAt) {
      return res.status(409).json({ success: false, message: "COD collection admin se confirm hone ke baad hi return request submit ho sakti hai." });
    }
    const item = order.items[itemIndex];
    if (!item) return res.status(404).json({ success: false, message: "Selected order item nahi mila." });
    if (quantity !== item.quantity) {
      return res.status(400).json({ success: false, message: "MVP mein ek order line ka full quantity return request ek hi baar submit hota hai." });
    }

    const refundAmountPaise = Math.round(Number(item.price) * 100) * quantity;
    const request = await ReturnRequest.create({
      orderId: order._id,
      itemIndex,
      productId: item.productId || null,
      sellerId: item.sellerId || null,
      productName: item.name,
      size: item.size,
      requestedQuantity: quantity,
      unitPricePaise: Math.round(Number(item.price) * 100),
      refundAmountPaise,
      reason,
      customerNote: note,
    });
    return res.status(201).json({
      success: true,
      message: "Return request submit ho gayi. Admin review pending hai.",
      returnRequest: {
        id: request._id,
        status: request.status,
        requestedQuantity: request.requestedQuantity,
        refundAmount: request.refundAmountPaise / 100,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: "Is product ke liye return request pehle se submit hai." });
    }
    console.error("Customer return request error:", error.message);
    return res.status(500).json({ success: false, message: "Return request submit nahi ho saki." });
  }
});

// COD-only orders without marketplace seller lines also need an explicit collection record.
router.post("/admin/:id/confirm-cod", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid order ID." });
  }
  try {
    const order = await Order.findById(req.params.id).lean();
    if (!order) return res.status(404).json({ success: false, message: "Order nahi mila." });
    if (order.paymentMethod !== "COD" || order.status !== "Delivered") {
      return res.status(409).json({ success: false, message: "Only fully delivered COD orders can be confirmed." });
    }
    if (order.items.some((item) => item.sellerId)) {
      return res.status(409).json({ success: false, message: "Seller orders must use the seller-ledger COD confirmation workflow." });
    }
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: "Delivered", codCollectedAt: null },
      { $set: { codCollectedAt: new Date(), codCollectedByAdminId: String(req.admin.id) } },
      { new: true }
    );
    if (!updated) return res.status(409).json({ success: false, message: "COD collection already confirmed or order changed. Refresh and retry." });
    res.json({ success: true, message: "COD collection recorded. Return requests can now be submitted.", order: updated });
  } catch (error) {
    console.error("COD collection record error:", error.message);
    res.status(500).json({ success: false, message: "COD collection could not be recorded." });
  }
});

// Admin-only return queue.
router.get("/admin/returns", requireAdmin, async (req, res) => {
  try {
    const returns = await ReturnRequest.find()
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    res.json({
      success: true,
      count: returns.length,
      returns: returns.map((item) => ({
        ...item,
        refundAmount: item.refundAmountPaise / 100,
        unitPrice: item.unitPricePaise / 100,
      })),
    });
  } catch (error) {
    console.error("Admin return queue error:", error.message);
    res.status(500).json({ success: false, message: "Return requests load nahi ho sakin." });
  }
});

router.patch("/admin/returns/:id", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid return request ID." });
  }
  const status = String(req.body?.status || "");
  const adminNote = String(req.body?.adminNote || "").trim().slice(0, 500);
  const inspectionNote = String(req.body?.inspectionNote || "").trim().slice(0, 500);
  const externalRefundReference = String(req.body?.externalRefundReference || "").trim();

  try {
    const current = await ReturnRequest.findById(req.params.id);
    if (!current) return res.status(404).json({ success: false, message: "Return request nahi mili." });

    const validTransition =
      (current.status === "Requested" && ["Approved", "Rejected"].includes(status)) ||
      (current.status === "Approved" && status === "Received") ||
      (current.status === "Received" && status === "Refunded");
    if (!validTransition) {
      return res.status(409).json({ success: false, message: "Invalid return status transition." });
    }
    if (status === "Received" && typeof req.body?.restockable !== "boolean") {
      return res.status(400).json({ success: false, message: "Inspection ke baad restockable Yes/No select karein." });
    }
    if (status === "Refunded" && (!externalRefundReference || externalRefundReference.length > 120)) {
      return res.status(400).json({ success: false, message: "Actual external refund ke baad valid UTR/payment reference enter karein." });
    }

    const update = {
      status,
      adminNote,
      reviewedByAdminId: String(req.admin.id),
      ...(status === "Received" ? { inspectionNote, restockable: req.body.restockable } : {}),
      ...(status === "Refunded" ? { externalRefundReference, refundedAt: new Date() } : {}),
    };
    const saved = await ReturnRequest.findOneAndUpdate(
      { _id: current._id, status: current.status },
      { $set: update },
      { new: true, runValidators: true }
    );
    if (!saved) return res.status(409).json({ success: false, message: "Return request concurrently update hui. Refresh karke retry karein." });

    res.json({
      success: true,
      message: status === "Refunded"
        ? "External refund reference record ho gaya. KARVIO ne payment transfer nahi ki."
        : `Return request ${status.toLowerCase()}.`,
      returnRequest: { ...saved.toObject(), refundAmount: saved.refundAmountPaise / 100 },
    });
  } catch (error) {
    console.error("Admin return update error:", error.message);
    res.status(500).json({ success: false, message: "Return request update nahi hui." });
  }
});

// Latest orders dekhne ki protected API
router.get("/", requireAdmin, async (req, res) => {
  try {
    const orders = await Order.find()
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    res.json({
      success: true,
      count: orders.length,
      orders,
    });
  } catch (error) {
    console.error("Orders fetch error:", error.message);

    res.status(500).json({
      success: false,
      message: "Orders load nahi ho sake.",
    });
  }
});

// Order status update karne ki protected API
router.patch("/:id/status", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const allowedStatuses = [
      "Pending",
      "Confirmed",
      "Shipped",
      "Delivered",
      "Cancelled",
    ];

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID.",
      });
    }

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order status.",
      });
    }

    const currentStatus = await Order.findById(id).select("status").lean();
    if (!currentStatus) {
      return res.status(404).json({ success: false, message: "Order nahi mila." });
    }
    if (!canTransitionOrderStatus(currentStatus.status, status)) {
      return res.status(409).json({
        success: false,
        message: `Order status ${currentStatus.status} se ${status} mein change nahi ho sakta.`,
      });
    }

    const session = await mongoose.startSession();
    let order;
    let alreadyCancelled = false;

    try {
      await session.withTransaction(async () => {
        const currentOrder = await Order.findById(id).session(session).lean();
        if (!currentOrder) {
          const error = new Error("ORDER_NOT_FOUND");
          error.code = "ORDER_NOT_FOUND";
          throw error;
        }

        // Re-check inside the transaction so concurrent admin updates cannot
        // bypass the state machine after the initial request validation.
        if (!canTransitionOrderStatus(currentOrder.status, status)) {
          const error = new Error("ORDER_STATUS_TRANSITION_INVALID");
          error.code = "ORDER_STATUS_TRANSITION_INVALID";
          throw error;
        }

        if (currentOrder.status === "Cancelled" && status !== "Cancelled") {
          const error = new Error("CANCELLED_ORDER_LOCKED");
          error.code = "CANCELLED_ORDER_LOCKED";
          throw error;
        }

        if (currentOrder.status === "Cancelled" && status === "Cancelled") {
          alreadyCancelled = true;
          order = currentOrder;
          return;
        }

        // Order status and inventory restoration commit or roll back together.
        const updatedOrder = await Order.findOneAndUpdate(
          { _id: id, status: currentOrder.status },
          { $set: { status, ...(status === "Delivered" && currentOrder.status !== "Delivered" ? { deliveredAt: new Date() } : {}) } },
          { new: true, runValidators: true, session }
        );

        if (!updatedOrder) {
          const error = new Error("ORDER_STATUS_CONFLICT");
          error.code = "ORDER_STATUS_CONFLICT";
          throw error;
        }

        if (status === "Cancelled") {
          const operations = buildRestockOperations(updatedOrder.items);
          if (operations.length) {
            await Product.bulkWrite(operations, { ordered: true, session });
          }
        }

        order = updatedOrder;
      });
    } catch (transactionError) {
      if (transactionError.code === "ORDER_NOT_FOUND") {
        return res.status(404).json({ success: false, message: "Order nahi mila." });
      }
      if (transactionError.code === "CANCELLED_ORDER_LOCKED") {
        return res.status(409).json({
          success: false,
          message: "Cancelled order ko dobara active nahi kiya ja sakta.",
        });
      }
      if (transactionError.code === "ORDER_STATUS_TRANSITION_INVALID") {
        return res.status(409).json({
          success: false,
          message: "Order status transition is not allowed. Refresh orders and try again.",
        });
      }
      if (transactionError.code === "ORDER_STATUS_CONFLICT") {
        return res.status(409).json({
          success: false,
          message: "Order status abhi badla hai. Orders refresh karke dobara try karein.",
        });
      }
      throw transactionError;
    } finally {
      await session.endSession();
    }

    if (alreadyCancelled) {
      return res.json({
        success: true,
        message: "Order pehle se cancelled hai.",
        order,
      });
    }

    res.json({
      success: true,
      message: status === "Cancelled"
        ? "Order cancel ho gaya aur stock restore kar diya gaya."
        : "Order status update ho gaya.",
      order,
    });
  } catch (error) {
    console.error("Order status update error:", error.message);

    res.status(500).json({
      success: false,
      message: "Order status update nahi hua.",
    });
  }
});

module.exports = router;
