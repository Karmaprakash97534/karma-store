const express = require("express");
const mongoose = require("mongoose");
const Review = require("../models/Review");
const Order = require("../models/Order");
const Product = require("../models/Product");
const requireAdmin = require("../middleware/requireAdmin");
const { requireCustomer } = require("../middleware/requireCustomer");

const router = express.Router();

// A customer may review only a product included in their own delivered order.
router.post("/", requireCustomer, async (req, res) => {
  const orderId = String(req.body?.orderId || "");
  const productId = String(req.body?.productId || "");
  const rating = Number(req.body?.rating);
  const title = String(req.body?.title || "").trim();
  const comment = String(req.body?.comment || "").trim();

  if (!mongoose.isValidObjectId(orderId) || !mongoose.isValidObjectId(productId)) {
    return res.status(400).json({ success: false, message: "Valid order and product IDs are required." });
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ success: false, message: "Rating must be a whole number from 1 to 5." });
  }
  if (!title || title.length > 100 || !comment || comment.length > 2000) {
    return res.status(400).json({ success: false, message: "Review title and comment are required (maximum 100 and 2,000 characters)." });
  }

  try {
    const order = await Order.findOne({
      _id: orderId,
      customerId: req.customer._id,
      status: "Delivered",
      "items.productId": productId,
    }).select("_id");
    if (!order) {
      return res.status(403).json({ success: false, message: "A review is allowed only for a product in your delivered account order." });
    }
    const product = await Product.findById(productId).select("_id");
    if (!product) return res.status(404).json({ success: false, message: "Product not found." });

    const review = await Review.create({
      productId, customerId: req.customer._id, orderId, rating, title, comment, status: "pending",
    });
    return res.status(201).json({
      success: true,
      message: "Review submitted for moderation. It will appear after approval.",
      review: { id: review._id, rating: review.rating, title: review.title, comment: review.comment, status: review.status },
    });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: "You have already reviewed this product for this order." });
    console.error("Review submission error:", error.message);
    return res.status(500).json({ success: false, message: "Could not submit review." });
  }
});

// Only moderated reviews are public.
router.get("/product/:productId", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.productId)) return res.status(400).json({ success: false, message: "Invalid product ID." });
  try {
    const [reviews, summary] = await Promise.all([
      Review.find({ productId: req.params.productId, status: "approved" })
        .select("rating title comment createdAt customerId")
        .populate("customerId", "name")
        .sort({ createdAt: -1 }).limit(50).lean(),
      Review.aggregate([
        { $match: { productId: new mongoose.Types.ObjectId(req.params.productId), status: "approved" } },
        { $group: { _id: null, averageRating: { $avg: "$rating" }, reviewCount: { $sum: 1 } } },
      ]),
    ]);
    return res.json({
      success: true,
      reviews: reviews.map((review) => ({
        id: review._id, rating: review.rating, title: review.title, comment: review.comment,
        createdAt: review.createdAt, reviewer: review.customerId?.name || "Verified customer",
        verifiedBuyer: true,
      })),
      summary: summary[0] || { averageRating: 0, reviewCount: 0 },
    });
  } catch (error) {
    console.error("Public review fetch error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load product reviews." });
  }
});

// Admin moderation queue.
router.get("/admin", requireAdmin, async (req, res) => {
  try {
    const status = ["pending", "approved", "rejected"].includes(req.query.status) ? req.query.status : "pending";
    const reviews = await Review.find({ status }).populate("productId", "name").populate("customerId", "name email").sort({ createdAt: -1 }).limit(100).lean();
    res.json({ success: true, count: reviews.length, reviews });
  } catch (error) {
    console.error("Review moderation queue error:", error.message);
    res.status(500).json({ success: false, message: "Could not load review queue." });
  }
});

router.patch("/:id/moderation", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid review ID." });
  const status = String(req.body?.status || "");
  if (!["approved", "rejected"].includes(status)) return res.status(400).json({ success: false, message: "Status must be approved or rejected." });
  try {
    const review = await Review.findByIdAndUpdate(
      req.params.id, { status, moderatedAt: new Date() }, { new: true, runValidators: true }
    ).select("-__v");
    if (!review) return res.status(404).json({ success: false, message: "Review not found." });
    res.json({ success: true, message: "Review " + status + ".", review });
  } catch (error) {
    console.error("Review moderation update error:", error.message);
    res.status(500).json({ success: false, message: "Could not update review status." });
  }
});

module.exports = router;
