const mongoose = require("mongoose");

const quoteStatusHistorySchema = new mongoose.Schema({
  fromStatus: { type: String, enum: ["Pending", "Contacted", "Quoted", "Accepted", "Declined"], required: true },
  toStatus: { type: String, enum: ["Pending", "Contacted", "Quoted", "Accepted", "Declined"], required: true },
  changedByAdminId: { type: String, required: true },
  note: { type: String, default: "", maxlength: 1000 },
  quotedUnitPrice: { type: Number, default: null, min: 0 },
  changedAt: { type: Date, required: true },
}, { _id: false });

const quoteRequestSchema = new mongoose.Schema({
  quoteBatchId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
  productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
  sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "Seller", default: null, index: true },
  productName: { type: String, required: true, trim: true, maxlength: 120 },
  requestedQuantity: { type: Number, required: true, min: 1, max: 1000000 },
  buyerName: { type: String, required: true, trim: true, maxlength: 100 },
  buyerEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  buyerPhone: { type: String, required: true, trim: true },
  businessName: { type: String, default: "", trim: true, maxlength: 120 },
  buyerGstin: { type: String, default: "", trim: true, uppercase: true, maxlength: 15 },
  purchaseOrderReference: { type: String, default: "", trim: true, maxlength: 80 },
  message: { type: String, default: "", trim: true, maxlength: 1000 },
  status: { type: String, enum: ["Pending", "Contacted", "Quoted", "Accepted", "Declined"], default: "Pending", index: true },
  quotedUnitPrice: { type: Number, default: null, min: 0 },
  sellerNote: { type: String, default: "", maxlength: 1000 },
  reviewedByAdminId: { type: String, default: "" },
  reviewedAt: { type: Date, default: null },
  statusHistory: { type: [quoteStatusHistorySchema], default: [] },
}, { timestamps: true });

quoteRequestSchema.index({ createdAt: -1 });
quoteRequestSchema.index({ status: 1, createdAt: -1 });
module.exports = mongoose.model("QuoteRequest", quoteRequestSchema);
