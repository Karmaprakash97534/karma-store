const mongoose = require("mongoose");

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    category: { type: String, required: true },
    brand: { type: String, default: "", trim: true, maxlength: 80 },
    description: { type: String, default: "" },
    price: { type: Number, required: true, min: 0 },
    image: { type: String, default: "" },
    // Additional product-specific gallery images; first image remains the listing hero.
    images: { type: [String], default: [], validate: [(items) => items.length <= 7, "A product can have at most 8 gallery images."] },
    sizes: { type: [String], default: ["S", "M", "L", "XL"] },
    stock: { type: Number, default: 0, min: 0 },
    active: { type: Boolean, default: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "Seller", default: null, index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Product", productSchema);
