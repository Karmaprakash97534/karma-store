const mongoose = require("mongoose");
const { normalizeBrandDisplayName } = require("../utils/brandIdentity");

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    category: { type: String, required: true },
    brand: { type: String, default: "", trim: true, maxlength: 80 },
    description: { type: String, default: "" },
    price: { type: Number, required: true, min: 0 },
    wholesaleEnabled: { type: Boolean, default: false },
    wholesalePrice: { type: Number, default: null, min: 0 },
    minimumOrderQuantity: { type: Number, default: 1, min: 1 },
    gstRate: { type: Number, default: 0, min: 0, max: 28 },
    hsnCode: { type: String, default: "", trim: true, maxlength: 8 },
    image: { type: String, default: "" },
    images: { type: [String], default: [] },
    material: { type: String, default: "" },
    fit: { type: String, default: "" },
    features: { type: [String], default: [] },
    styleCode: { type: String, default: "" },
    sourceUrl: { type: String, default: "" },
    sizes: { type: [String], default: ["S", "M", "L", "XL"] },
    stock: { type: Number, default: 0, min: 0 },
    active: { type: Boolean, default: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "Seller", default: null, index: true },
    approvalStatus: { type: String, enum: ["pending", "approved", "rejected"], default: "approved", index: true },
    approvalNote: { type: String, default: "", maxlength: 300 },
  },
  { timestamps: true }
);

productSchema.pre("validate", function normalizeBrandBeforeValidation() {
  this.brand = normalizeBrandDisplayName(this.brand);
});

module.exports = mongoose.model("Product", productSchema);
