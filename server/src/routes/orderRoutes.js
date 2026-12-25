
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Order = require("../models/Order");
const { optionalCustomer } = require("../middleware/requireCustomer");

const router = express.Router();

router.post("/", optionalCustomer, async (req, res) => {
  const decremented = [];

  // Zaroorat padne par stock ko wapas restore karein.
  async function restoreStock() {
    for (const item of decremented) {
      await Product.updateOne(
        { _id: item.id },
        { $inc: { stock: item.quantity } }
      );
    }
    decremented.length = 0;
  }

  try {
    const {
      customerName,
      phone,
      shippingAddress,
      city,
      state,
      pincode,
      items,
    } = req.body;

    if (
      !customerName?.trim() ||
      !phone ||
      !shippingAddress?.trim() ||
      !city?.trim() ||
      !state?.trim() ||
      !pincode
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

    // Customer se aayi hui price par bharosa na karein.
    // Price aur stock hamesha MongoDB se liye jayenge.
    const stockTotals = new Map();

    for (const item of items) {
      if (
        !mongoose.isValidObjectId(item.productId) ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        typeof item.size !== "string" ||
        !item.size.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Cart mein kisi product ki details galat hain.",
        });
      }

      const id = String(item.productId);
      stockTotals.set(
        id,
        (stockTotals.get(id) || 0) + item.quantity
      );
    }

    const productIds = [...stockTotals.keys()];
    const products = await Product.find({
      _id: { $in: productIds },
      active: true,
    });

    const productMap = new Map(
      products.map((product) => [String(product._id), product])
    );

    if (products.length !== productIds.length) {
      return res.status(400).json({
        success: false,
        message: "Koi product available nahi hai. Cart refresh karein.",
      });
    }

    // Quantity aur selected size validate karein.
    for (const [id, quantity] of stockTotals) {
      const product = productMap.get(id);

      if (product.stock < quantity) {
        return res.status(409).json({
          success: false,
          message: `${product.name} ka required stock available nahi hai.`,
        });
      }
    }

    const orderItems = [];

    for (const item of items) {
      const product = productMap.get(String(item.productId));
      const size = item.size.trim();

      if (!product.sizes.includes(size)) {
        return res.status(400).json({
          success: false,
          message: `${product.name} ke liye selected size available nahi hai.`,
        });
      }

      orderItems.push({
        productId: product._id,
        name: product.name,
        image: product.image,
        price: product.price,
        size,
        quantity: item.quantity,
      });
    }

    const subtotal = orderItems.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );

    // ₹1,999 ya usse zyada par free shipping.
    const shippingFee = subtotal >= 1999 ? 0 : 99;
    const total = subtotal + shippingFee;

    // Stock ko atomically per product update karein.
    for (const [id, quantity] of stockTotals) {
      const result = await Product.updateOne(
        {
          _id: id,
          active: true,
          stock: { $gte: quantity },
        },
        { $inc: { stock: -quantity } }
      );

      if (result.modifiedCount !== 1) {
        await restoreStock();

        return res.status(409).json({
          success: false,
          message: "Stock badal gaya hai. Cart dobara check karein.",
        });
      }

      decremented.push({ id, quantity });
    }

    const order = await Order.create({
      customerId: req.customer?._id || null,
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
    });

    res.status(201).json({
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
    try {
      await restoreStock();
    } catch (rollbackError) {
      console.error("Stock restore error:", rollbackError.message);
    }

    console.error("Order creation error:", error.message);

    res.status(500).json({
      success: false,
      message: "Order save nahi ho saka. Dobara try karein.",
    });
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

// Order status update: enforce forward-only transitions and restore stock on cancellation.
const { canTransitionOrderStatus } = require("../utils/orderStatus");

router.patch("/:id/status", requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { status } = req.body || {};
  const allowedStatuses = ["Pending", "Confirmed", "Shipped", "Delivered", "Cancelled"];

  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ success: false, message: "Invalid order ID." });
  }

  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({ success: false, message: "Invalid order status." });
  }

  let session;
  try {
    session = await mongoose.startSession();
    let outcome;

    // The order transition and inventory restock must commit together.
    // MongoDB transactions require a replica set or sharded cluster (e.g. Atlas).
    await session.withTransaction(async () => {
      const order = await Order.findById(id).session(session);

      if (!order) {
        outcome = { httpStatus: 404, body: { success: false, message: "Order nahi mila." } };
        return;
      }

      if (!canTransitionOrderStatus(order.status, status)) {
        outcome = {
          httpStatus: 409,
          body: {
            success: false,
            message: `Order status ${order.status} se ${status} nahi kiya ja sakta.`,
            currentStatus: order.status,
          },
        };
        return;
      }

      if (order.status === status) {
        outcome = {
          httpStatus: 200,
          body: { success: true, message: "Order status pehle se yahi hai.", order },
        };
        return;
      }

      if (status === "Cancelled") {
        for (const item of order.items) {
          const result = await Product.updateOne(
            { _id: item.productId },
            { $inc: { stock: item.quantity } },
            { session }
          );

          if (result.matchedCount !== 1) {
            throw new Error(`Inventory product missing for order item ${item.productId}`);
          }
        }
      }

      order.status = status;
      await order.save({ session });
      outcome = {
        httpStatus: 200,
        body: {
          success: true,
          message: status === "Cancelled"
            ? "Order cancel ho gaya aur stock inventory mein restore ho gaya."
            : "Order status update ho gaya.",
          order,
        },
      };
    });

    if (!outcome) {
      return res.status(500).json({ success: false, message: "Order status update nahi hua." });
    }
    return res.status(outcome.httpStatus).json(outcome.body);
  } catch (error) {
    console.error("Order status update error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Order status update nahi hua. Database transaction support check karein.",
    });
  } finally {
    if (session) await session.endSession();
  }
});

module.exports = router;
