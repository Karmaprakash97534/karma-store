
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Order = require("../models/Order");
const { buildRestockOperations } = require("../utils/orderStock");

const router = express.Router();

router.post("/", async (req, res) => {
  const idempotencyKey = String(req.get("Idempotency-Key") || "").trim();
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) {
    return res.status(400).json({
      success: false,
      message: "Checkout request key missing or invalid. Please retry checkout.",
    });
  }

  const {
    customerName, phone, shippingAddress, city, state, pincode, items,
  } = req.body || {};

  if (
    !customerName?.trim() || !phone || !shippingAddress?.trim() ||
    !city?.trim() || !state?.trim() || !pincode
  ) {
    return res.status(400).json({ success: false, message: "Customer ki saari details bharna zaroori hai." });
  }
  if (!/^[6-9]\d{9}$/.test(String(phone).trim())) {
    return res.status(400).json({ success: false, message: "Sahi 10-digit Indian mobile number enter karein." });
  }
  if (!/^\d{6}$/.test(String(pincode).trim())) {
    return res.status(400).json({ success: false, message: "Sahi 6-digit PIN code enter karein." });
  }
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return res.status(400).json({ success: false, message: "Cart mein valid products add karein." });
  }

  const normalizedItems = [];
  const stockTotals = new Map();
  for (const item of items) {
    if (
      !mongoose.isValidObjectId(item.productId) ||
      !Number.isInteger(item.quantity) || item.quantity < 1 ||
      typeof item.size !== "string" || !item.size.trim()
    ) {
      return res.status(400).json({ success: false, message: "Cart mein kisi product ki details galat hain." });
    }
    const productId = String(item.productId);
    const size = item.size.trim();
    normalizedItems.push({ productId, quantity: item.quantity, size });
    stockTotals.set(productId, (stockTotals.get(productId) || 0) + item.quantity);
  }

  const crypto = require("node:crypto");
  const requestHash = crypto.createHash("sha256").update(JSON.stringify({
    customerName: customerName.trim(),
    phone: String(phone).trim(),
    shippingAddress: shippingAddress.trim(),
    city: city.trim(),
    state: state.trim(),
    pincode: String(pincode).trim(),
    items: normalizedItems,
  })).digest("hex");

  try {
    const priorOrder = await Order.findOne({ idempotencyKey }).lean();
    if (priorOrder) {
      if (priorOrder.requestHash !== requestHash) {
        return res.status(409).json({ success: false, message: "Checkout key already used with different details. Refresh checkout and try again." });
      }
      return res.status(200).json({
        success: true,
        replayed: true,
        message: "Order pehle hi successfully place ho chuka hai.",
        order: { id: priorOrder._id, status: priorOrder.status, subtotal: priorOrder.subtotal, shippingFee: priorOrder.shippingFee, total: priorOrder.total },
      });
    }

    const session = await mongoose.startSession();
    let order;
    try {
      await session.withTransaction(async () => {
        const existing = await Order.findOne({ idempotencyKey }).session(session).lean();
        if (existing) {
          if (existing.requestHash !== requestHash) {
            const error = new Error("IDEMPOTENCY_CONFLICT");
            error.code = "IDEMPOTENCY_CONFLICT";
            throw error;
          }
          order = existing;
          return;
        }

        const productIds = [...stockTotals.keys()];
        const products = await Product.find({
          _id: { $in: productIds }, active: true,
        }).session(session);
        const productMap = new Map(products.map((product) => [String(product._id), product]));
        if (products.length !== productIds.length) {
          const error = new Error("PRODUCT_UNAVAILABLE");
          error.code = "PRODUCT_UNAVAILABLE";
          throw error;
        }

        const orderItems = [];
        for (const item of normalizedItems) {
          const product = productMap.get(item.productId);
          if (!product.sizes.includes(item.size)) {
            const error = new Error("INVALID_SIZE");
            error.code = "INVALID_SIZE";
            throw error;
          }
          orderItems.push({
            productId: product._id, name: product.name, image: product.image,
            price: product.price, size: item.size, quantity: item.quantity,
          });
        }

        const subtotal = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
        const shippingFee = subtotal >= 1999 ? 0 : 99;
        for (const [id, quantity] of stockTotals) {
          const result = await Product.updateOne(
            { _id: id, active: true, stock: { $gte: quantity } },
            { $inc: { stock: -quantity } },
            { session }
          );
          if (result.modifiedCount !== 1) {
            const error = new Error("STOCK_CONFLICT");
            error.code = "STOCK_CONFLICT";
            throw error;
          }
        }

        const created = new Order({
          idempotencyKey,
          requestHash,
          customer: {
            name: customerName.trim(), phone: String(phone).trim(),
            address: shippingAddress.trim(), city: city.trim(),
            state: state.trim(), pincode: String(pincode).trim(),
          },
          items: orderItems,
          subtotal,
          shippingFee,
          total: subtotal + shippingFee,
          paymentMethod: "COD",
          status: "Pending",
        });
        await created.save({ session });
        order = created;
      });
    } finally {
      await session.endSession();
    }

    return res.status(201).json({
      success: true,
      message: "Order successfully place ho gaya!",
      order: { id: order._id, status: order.status, subtotal: order.subtotal, shippingFee: order.shippingFee, total: order.total },
    });
  } catch (error) {
    if (error.code === 11000) {
      const existing = await Order.findOne({ idempotencyKey }).lean();
      if (existing && existing.requestHash === requestHash) {
        return res.status(200).json({
          success: true, replayed: true,
          message: "Order pehle hi successfully place ho chuka hai.",
          order: { id: existing._id, status: existing.status, subtotal: existing.subtotal, shippingFee: existing.shippingFee, total: existing.total },
        });
      }
    }
    if (error.code === "IDEMPOTENCY_CONFLICT") {
      return res.status(409).json({ success: false, message: "Checkout key already used with different details. Refresh checkout and try again." });
    }
    if (error.code === "PRODUCT_UNAVAILABLE") {
      return res.status(400).json({ success: false, message: "Koi product available nahi hai. Cart refresh karein." });
    }
    if (error.code === "INVALID_SIZE") {
      return res.status(400).json({ success: false, message: "Selected product size available nahi hai." });
    }
    if (error.code === "STOCK_CONFLICT") {
      return res.status(409).json({ success: false, message: "Stock badal gaya hai. Cart dobara check karein." });
    }
    console.error("Order creation transaction failed:", error.message);
    return res.status(500).json({ success: false, message: "Order save nahi ho saka. Dobara try karein." });
  }
});

const requireAdmin = require("../middleware/requireAdmin");


// Customer order tracking: order ID + checkout mobile number are required.
// Only shipment details are returned; private delivery address is never exposed.
router.get("/track/:id", async (req, res) => {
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
      .select("_id createdAt status items subtotal shippingFee total paymentMethod")
      .lean();

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order nahi mila. Order ID aur mobile number check karein.",
      });
    }

    return res.json({ success: true, order });
  } catch (error) {
    console.error("Order tracking error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Order status abhi check nahi ho pa raha. Dobara try karein.",
    });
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

        const { canTransitionOrderStatus } = require("../utils/orderStatus");
        if (!canTransitionOrderStatus(currentOrder.status, status)) {
          const error = new Error("ORDER_STATUS_TRANSITION_INVALID");
          error.code = "ORDER_STATUS_TRANSITION_INVALID";
          throw error;
        }

        if (currentOrder.status === status) {
          alreadyCancelled = status === "Cancelled";
          order = currentOrder;
          return;
        }

        // Order status and inventory restoration commit or roll back together.
        const updatedOrder = await Order.findOneAndUpdate(
          { _id: id, status: currentOrder.status },
          { $set: { status } },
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
          message: "Order status ka yeh transition allowed nahi hai. Current status refresh karein.",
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
