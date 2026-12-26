require("dotenv").config();
const mongoose = require("mongoose");
const Product = require("./models/Product");

// Maps the exact 28 currently live KARVIO catalogue slugs. Updates only image URLs; prices, stock, orders, and customer data are untouched.
const imageBySlug = {
  "classic-black-t-shirt": "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",
  "premium-white-shirt": "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=85",
  "blue-denim-jeans": "https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=85",
  "casual-grey-hoodie": "https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=85",
  // Current live KARVIO catalogue slugs (verified from the production products API).
  "black-zip-hoodie": "https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=85",
  "minimalist-backpack": "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=85",
  "classic-leather-belt": "https://images.unsplash.com/photo-1664286074176-5206ee5dc878?auto=format&fit=crop&w=900&q=85",
  "classic-sports-shoes": "https://images.unsplash.com/photo-1637437757614-6491c8e915b5?auto=format&fit=crop&w=900&q=85",
  "black-running-shoes": "https://images.unsplash.com/photo-1460353581641-37baddab0fa2?auto=format&fit=crop&w=900&q=85",
  "white-casual-sneakers": "https://images.unsplash.com/photo-1549298916-b41d501d3772?auto=format&fit=crop&w=900&q=85",
  "womens-casual-dress": "https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=900&q=85",
  "womens-denim-jacket": "https://images.unsplash.com/photo-1543076447-215ad9ba6923?auto=format&fit=crop&w=900&q=85",
  "womens-black-leggings": "https://images.unsplash.com/photo-1597586741230-8319e7e9246a?auto=format&fit=crop&w=900&q=85",
  "womens-floral-top": "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=900&q=85",
  "mens-track-pants": "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=900&q=85",
  "mens-polo-tshirt": "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",
  "mens-casual-jacket": "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=900&q=85",
  "navy-sweatshirt": "https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=85",
  "beige-chino-trousers": "https://images.unsplash.com/photo-1473966968600-fa801b869a1a?auto=format&fit=crop&w=900&q=85",
  "grey-denim-jeans": "https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=85",
  "black-slim-jeans": "https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=85",
  "checked-cotton-shirt": "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=85",
  "black-slim-fit-shirt": "https://images.unsplash.com/photo-1603252109303-2751441dd157?auto=format&fit=crop&w=900&q=85",
  "sky-blue-casual-shirt": "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=85",
  "oversized-graphic-t-shirt": "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",
  "olive-green-t-shirt": "https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=900&q=85",
  "navy-blue-t-shirt": "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",
  "premium-white-t-shirt": "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=85"
};

async function updateProductImages() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI missing. Configure server/.env first.");
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const entries = Object.entries(imageBySlug);
    if (entries.length !== 28) throw new Error(`Expected 28 curated live product image mappings, found ${entries.length}.`);
    const existing = await Product.find({ slug: { $in: entries.map(([slug]) => slug) } }).select("slug").lean();
    const existingSlugs = new Set(existing.map((product) => product.slug));
    const unmatched = entries.map(([slug]) => slug).filter((slug) => !existingSlugs.has(slug));
    const operations = entries
      .filter(([slug]) => existingSlugs.has(slug))
      .map(([slug, image]) => ({
        updateOne: { filter: { slug }, update: { $set: { image } } }
      }));
    const result = operations.length
      ? await Product.bulkWrite(operations, { ordered: false })
      : { modifiedCount: 0, matchedCount: 0 };
    console.log(`Product photo update complete. Updated: ${result.modifiedCount}; matched: ${result.matchedCount}; catalogue slugs not found: ${unmatched.length}.`);
    if (unmatched.length) console.log(`Unmatched slugs (left untouched): ${unmatched.join(", ")}`);
    console.log("Only image URLs were changed. Product names, prices, stock, orders and customer records were not modified.");
  } catch (error) {
    console.error("Product photo update failed:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

updateProductImages();
