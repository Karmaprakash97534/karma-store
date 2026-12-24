const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
const mongoose = require("mongoose");
const Product = require("./models/Product");

const products = [
  {
    name: "Classic Black T-Shirt",
    slug: "classic-black-t-shirt",
    category: "T-Shirts",
    description: "Comfortable black casual T-shirt.",
    price: 499,
    image: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",
    sizes: ["S", "M", "L", "XL"],
    stock: 25,
    active: true,
  },
  {
    name: "Premium White Shirt",
    slug: "premium-white-shirt",
    category: "Shirts",
    description: "Stylish white shirt for everyday wear.",
    price: 899,
    image: "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=85",
    sizes: ["S", "M", "L", "XL"],
    stock: 15,
    active: true,
  },
  {
    name: "Blue Denim Jeans",
    slug: "blue-denim-jeans",
    category: "Jeans",
    description: "Modern blue denim jeans.",
    price: 1299,
    image: "https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=85",
    sizes: ["30", "32", "34", "36"],
    stock: 20,
    active: true,
  },
  {
    name: "Casual Grey Hoodie",
    slug: "casual-grey-hoodie",
    category: "Hoodies",
    description: "Soft grey hoodie for a casual look.",
    price: 1499,
    image: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=85",
    sizes: ["S", "M", "L", "XL"],
    stock: 12,
    active: true,
  },
  {
    "name": "Wireless Bluetooth Headphones",
    "slug": "wireless-bluetooth-headphones",
    "category": "Electronics",
    "description": "Everyday wireless audio for music, calls and travel.",
    "price": 1499,
    "image": "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 30,
    "active": true
  },
  {
    "name": "Smart Fitness Watch",
    "slug": "smart-fitness-watch",
    "category": "Electronics",
    "description": "A smart wearable for daily activity and notifications.",
    "price": 2299,
    "image": "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 18,
    "active": true
  },
  {
    "name": "Minimal Table Lamp",
    "slug": "minimal-table-lamp",
    "category": "Home & Kitchen",
    "description": "A clean modern lamp for your bedside or workspace.",
    "price": 1199,
    "image": "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 16,
    "active": true
  },
  {
    "name": "Ceramic Coffee Mug Set",
    "slug": "ceramic-coffee-mug-set",
    "category": "Home & Kitchen",
    "description": "Simple ceramic mugs for everyday coffee and tea.",
    "price": 699,
    "image": "https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 40,
    "active": true
  },
  {
    "name": "Daily Skincare Essentials",
    "slug": "daily-skincare-essentials",
    "category": "Beauty",
    "description": "A simple daily skincare starter set.",
    "price": 899,
    "image": "https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 24,
    "active": true
  },
  {
    "name": "Yoga Mat",
    "slug": "karvio-yoga-mat",
    "category": "Sports",
    "description": "Comfortable exercise mat for stretching and home workouts.",
    "price": 799,
    "image": "https://images.unsplash.com/photo-1592432678016-e910b452f9a2?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 22,
    "active": true
  },
  {
    "name": "Educational Building Blocks",
    "slug": "educational-building-blocks",
    "category": "Toys & Baby",
    "description": "Creative building blocks for imaginative play.",
    "price": 599,
    "image": "https://images.unsplash.com/photo-1587654780291-39c9404d746b?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 28,
    "active": true
  },
  {
    "name": "Classic Notebook Set",
    "slug": "classic-notebook-set",
    "category": "Books",
    "description": "A practical notebook set for notes, lists and planning.",
    "price": 349,
    "image": "https://images.unsplash.com/photo-1531346878377-a5be20888e57?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 50,
    "active": true
  }
];

async function seedProducts() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI missing. Configure server/.env first.");
  }

  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const operations = products.map((product) => ({
      updateOne: {
        filter: { slug: product.slug },
        update: { $set: product },
        upsert: true,
      },
    }));

    const result = await Product.bulkWrite(operations);
    console.log(
      `Demo catalogue synced. Added: ${result.upsertedCount}; updated: ${result.modifiedCount}.`
    );
  } catch (error) {
    console.error("Error syncing demo products:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedProducts();
