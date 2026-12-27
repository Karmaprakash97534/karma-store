
const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Order = require("../models/Order");
const {
  validateAndAggregateCartItems,
  calculateOrderTotals,
} = require("../utils/checkoutValidation");
const { reserveStock } = require("../utils/stockReservation");

const router = express.Router();

router.post("/", async (req, res) => {
  let rollbackReservedStock = async () => {};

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

    const cartValidation = validateAndAggregateCartItems(
      items,
      mongoose.isValidObjectId
    );

    if (cartValidation.error) {
      return res.status(400).json({
        success: false,
        message: cartValidation.error,
      });
    }

    const { stockTotals } = cartValidation;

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

    const totals = calculateOrderTotals(orderItems);
    if (totals.error) {
      return res.status(400).json({ success: false, message: totals.error });
    }
    const { subtotal, shippingFee, total } = totals;

    // Har product ka stock conditional atomic update se reserve karein.
    const reservation = await reserveStock(
      stockTotals,
      (id, quantity) =>
        Product.updateOne(
          {
            _id: id,
            active: true,
            stock: { $gte: quantity },
          },
          { $inc: { stock: -quantity } }
        ),
      async (id, quantity) => {
        const result = await Product.updateOne(
          { _id: id },
          { $inc: { stock: quantity } }
        );
        if (result.modifiedCount !== 1) {
          throw new Error(`Unable to restore reserved stock for product ${id}`);
        }
        return result;
      }
    );
    rollbackReservedStock = reservation.rollback;

    if (!reservation.success) {
      return res.status(409).json({
        success: false,
        message: "Stock badal gaya hai. Cart dobara check karein.",
      });
    }

    const order = await Order.create({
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
      await rollbackReservedStock();
    } catch (rollbackError) {
      console.error("Stock restore error:", rollbackError.message);
    }

    if (typeof error.rollback === "function") {
      try {
        await error.rollback();
        console.error("Stock rollback recovered after retry.");
      } catch (rollbackRetryError) {
        console.error("Stock rollback retry failed; manual stock reconciliation may be required:", rollbackRetryError.message);
      }
    } else if (error.rollbackError) {
      console.error("Stock rollback failed; manual stock reconciliation may be required:", error.rollbackError.message);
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

    const order = await Order.findByIdAndUpdate(
      id,
      { status },
      { new: true, runValidators: true }
    );

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order nahi mila.",
      });
    }

    res.json({
      success: true,
      message: "Order status update ho gaya.",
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
