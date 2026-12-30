"use strict";

const mongoose = require("mongoose");

const productReviewSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
  customerName: { type: String, required: true, trim: true, maxlength: 80 },
  rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
  title: { type: String, default: "", trim: true, maxlength: 100 },
  comment: { type: String, required: true, trim: true, maxlength: 1500 },
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
  moderatedAt: { type: Date, default: null },
  moderatedByAdminId: { type: String, default: null },
}, { timestamps: true });

productReviewSchema.index({ orderId: 1, productId: 1 }, { unique: true });
productReviewSchema.index({ productId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model("ProductReview", productReviewSchema);
