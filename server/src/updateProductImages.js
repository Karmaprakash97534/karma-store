require("dotenv").config();
const mongoose = require("mongoose");
const Product = require("./models/Product");

// Safe image-only migration for verified current catalogue slugs.
// Does not modify names, prices, stock, orders, reviews, or customer data.
const imageBySlug = {
  "black-zip-hoodie": "https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=1000&q=90",
  "minimalist-backpack": "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=1000&q=90",
  "classic-leather-belt": "https://images.unsplash.com/photo-1624222247344-550fb8e07a6e?auto=format&fit=crop&w=1000&q=90",
  "classic-sports-shoes": "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1000&q=90",
  "black-running-shoes": "https://images.unsplash.com/photo-1552346154-21d32810aba3?auto=format&fit=crop&w=1000&q=90",
  "white-casual-sneakers": "https://images.unsplash.com/photo-1525966222134-fcfa99b8ae77?auto=format&fit=crop&w=1000&q=90",
  "womens-casual-dress": "https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=1000&q=90",
  "womens-denim-jacket": "https://images.unsplash.com/photo-1543076447-215ad9ba6923?auto=format&fit=crop&w=1000&q=90",
  "womens-black-leggings": "https://images.unsplash.com/photo-1506629905607-d9b297d0d3a6?auto=format&fit=crop&w=1000&q=90",
  "womens-floral-top": "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1000&q=90",
  "mens-track-pants": "https://images.unsplash.com/photo-1552902865-b72c031ac5ea?auto=format&fit=crop&w=1000&q=90",
  "mens-polo-tshirt": "https://images.unsplash.com/photo-1586790170083-2f9ceadc732d?auto=format&fit=crop&w=1000&q=90",
  "mens-casual-jacket": "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=1000&q=90",
  "navy-sweatshirt": "https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=1000&q=90",
  "beige-chino-trousers": "https://images.unsplash.com/photo-1473966968600-fa801b869a1a?auto=format&fit=crop&w=1000&q=90",
  "grey-denim-jeans": "https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=1000&q=90",
  "black-slim-jeans": "https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=1000&q=90",
  "checked-cotton-shirt": "https://images.unsplash.com/photo-1598033129183-c4f50c736f10?auto=format&fit=crop&w=1000&q=90",
  "black-slim-fit-shirt": "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=1000&q=90",
  "sky-blue-casual-shirt": "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=1000&q=90",
  "oversized-graphic-t-shirt": "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=1000&q=90",
  "olive-green-t-shirt": "https://images.unsplash.com/photo-1503341504253-dff4815485f1?auto=format&fit=crop&w=1000&q=90",
  "navy-blue-t-shirt": "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=1000&q=90",
  "premium-white-t-shirt": "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=1000&q=90",
  "premium-white-shirt": "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=1000&q=90",
  "blue-denim-jeans": "https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=1000&q=90",
  "casual-grey-hoodie": "https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=1000&q=90",
  "classic-black-t-shirt": "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=1000&q=90"
};

async function updateProductImages() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI missing. Configure server/.env first.");
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const operations = Object.entries(imageBySlug).map(([slug, image]) => ({
      updateOne: { filter: { slug }, update: { $set: { image } } }
    }));
    const result = await Product.bulkWrite(operations, { ordered: false });
    console.log(`Product photos updated: ${result.modifiedCount}; matched: ${result.matchedCount}; configured: ${operations.length}. No prices, stock, orders, reviews, or customer records changed.`);
  } catch (error) {
    console.error("Product photo update failed:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

updateProductImages();
