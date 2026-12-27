const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
const mongoose = require("mongoose");
const Product = require("./models/Product");
const { buildExpansionCatalog } = require("./catalogExpansion");

const products = [
  {
    name: "Classic Black T-Shirt",
    slug: "classic-black-t-shirt",
    category: "T-Shirts",
    brand: "KARVIO Basics",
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
    brand: "KARVIO Basics",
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
    brand: "KARVIO Basics",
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
    brand: "KARVIO Basics",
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
    brand: "KARVIO Tech",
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
    brand: "KARVIO Tech",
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
    brand: "KARVIO Living",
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
    brand: "KARVIO Living",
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
    brand: "KARVIO Care",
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
    brand: "KARVIO Active",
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
    brand: "KARVIO Play",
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
    brand: "KARVIO Paper",
    "description": "A practical notebook set for notes, lists and planning.",
    "price": 349,
    "image": "https://images.unsplash.com/photo-1531346878377-a5be20888e57?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 50,
    "active": true
  },
  {
    "name": "Cotton Everyday Polo T-Shirt",
    "slug": "cotton-everyday-polo-t-shirt",
    "category": "T-Shirts",
    "brand": "KARVIO Basics",
    "description": "Breathable cotton polo for everyday casual wear.",
    "price": 699,
    "image": "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "S",
      "M",
      "L",
      "XL"
    ],
    "stock": 20,
    "active": true
  },
  {
    "name": "Women's Casual Printed Top",
    "slug": "womens-casual-printed-top",
    "category": "Shirts",
    "brand": "KARVIO Basics",
    "description": "Easy-to-style printed top for daily outfits.",
    "price": 799,
    "image": "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "S",
      "M",
      "L",
      "XL"
    ],
    "stock": 18,
    "active": true
  },
  {
    "name": "Portable Bluetooth Speaker",
    "slug": "portable-bluetooth-speaker",
    "category": "Electronics",
    "brand": "KARVIO Tech",
    "description": "Compact wireless speaker for home and travel listening.",
    "price": 1199,
    "image": "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 22,
    "active": true
  },
  {
    "name": "Wireless Optical Mouse",
    "slug": "wireless-optical-mouse",
    "category": "Electronics",
    "brand": "KARVIO Tech",
    "description": "Wireless optical mouse for everyday laptop and desktop use.",
    "price": 499,
    "image": "https://images.unsplash.com/photo-1527814050087-3793815479db?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 35,
    "active": true
  },
  {
    "name": "Insulated Stainless Steel Bottle",
    "slug": "insulated-steel-bottle",
    "category": "Home & Kitchen",
    "brand": "KARVIO Living",
    "description": "Reusable insulated bottle for everyday hydration.",
    "price": 599,
    "image": "https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 32,
    "active": true
  },
  {
    "name": "Cotton Cushion Cover Set",
    "slug": "cotton-cushion-cover-set",
    "category": "Home & Kitchen",
    "brand": "KARVIO Living",
    "description": "Decorative cushion covers to refresh your living space.",
    "price": 499,
    "image": "https://images.unsplash.com/photo-1584100936595-c0654b55a2e2?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 26,
    "active": true
  },
  {
    "name": "Gentle Face Cleanser",
    "slug": "gentle-face-cleanser",
    "category": "Beauty",
    "brand": "KARVIO Care",
    "description": "Gentle daily facial cleanser. Check ingredients before use.",
    "price": 299,
    "image": "https://images.unsplash.com/photo-1556229010-6c3f2c9ca5f8?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 40,
    "active": true
  },
  {
    "name": "Moisturising Body Lotion",
    "slug": "moisturising-body-lotion",
    "category": "Beauty",
    "brand": "KARVIO Care",
    "description": "Everyday body moisturiser for a smooth skin feel.",
    "price": 399,
    "image": "https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 28,
    "active": true
  },
  {
    "name": "Adjustable Hand Gripper",
    "slug": "adjustable-hand-gripper",
    "category": "Sports",
    "brand": "KARVIO Active",
    "description": "Compact hand-strength training accessory.",
    "price": 349,
    "image": "https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 24,
    "active": true
  },
  {
    "name": "Sports Training Water Bottle",
    "slug": "sports-training-water-bottle",
    "category": "Sports",
    "brand": "KARVIO Active",
    "description": "Reusable bottle for gym sessions and outdoor activities.",
    "price": 449,
    "image": "https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 30,
    "active": true
  },
  {
    "name": "Soft Plush Teddy Bear",
    "slug": "soft-plush-teddy-bear",
    "category": "Toys & Baby",
    "brand": "KARVIO Play",
    "description": "Soft plush toy for gifting and imaginative play.",
    "price": 499,
    "image": "https://images.unsplash.com/photo-1559454403-b8fb88521f11?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 20,
    "active": true
  },
  {
    "name": "Colouring and Activity Set",
    "slug": "colouring-and-activity-set",
    "category": "Toys & Baby",
    "brand": "KARVIO Play",
    "description": "Creative activity set for drawing and colouring.",
    "price": 299,
    "image": "https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 34,
    "active": true
  },
  {
    "name": "Daily Planner Notebook",
    "slug": "daily-planner-notebook",
    "category": "Books",
    "brand": "KARVIO Paper",
    "description": "Undated planner notebook for goals, notes and daily tasks.",
    "price": 249,
    "image": "https://images.unsplash.com/photo-1531346878377-a5be20888e57?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 45,
    "active": true
  },
  {
    "name": "Ballpoint Pen Pack",
    "slug": "ballpoint-pen-pack",
    "category": "Books",
    "brand": "KARVIO Paper",
    "description": "Everyday writing pen pack for study and office use.",
    "price": 149,
    "image": "https://images.unsplash.com/photo-1583485088034-697b5bc54ccd?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "One Size"
    ],
    "stock": 60,
    "active": true
  },
  {
    "name": "Premium Basmati Rice 1 kg",
    "slug": "premium-basmati-rice-1kg",
    "category": "Grocery",
    "brand": "KARVIO Daily",
    "description": "Pantry staple rice listing. Pack size: 1 kg.",
    "price": 179,
    "image": "https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "1 kg"
    ],
    "stock": 50,
    "active": true
  },
  {
    "name": "Roasted Almonds 200 g",
    "slug": "roasted-almonds-200g",
    "category": "Grocery",
    "brand": "KARVIO Daily",
    "description": "Packaged snack listing. Pack size: 200 g.",
    "price": 249,
    "image": "https://images.unsplash.com/photo-1508061253366-f7da158b6d46?auto=format&fit=crop&w=900&q=85",
    "sizes": [
      "200 g"
    ],
    "stock": 40,
    "active": true
  },

  {
    name: "PUMA Class Men's Full-Zip Fleece Hoodie",
    slug: "puma-class-mens-full-zip-fleece-hoodie",
    category: "Hoodies",
    brand: "PUMA",
    description: "Official PUMA India listing. Fleece main material; regular fit; adjustable drawcord hood; full-zip front; kangaroo pocket; ribbed cuffs and hem. PUMA states the product is made with at least 50% recycled materials. Price checked on the official PUMA India product page; verify current price and size availability before purchase.",
    price: 2599,
    image: "https://images.puma.com/image/upload/f_auto,q_auto,b_rgb:fafafa,w_600,h_600/global/694709/01/mod01/fnd/IND/fmt/png/PUMA-Class-Men's-Full-Zip-Fleece-Hoodie",
    images: [
      "https://images.puma.com/image/upload/f_auto,q_auto,b_rgb:fafafa,w_600,h_600/global/694709/01/mod01/fnd/IND/fmt/png/PUMA-Class-Men's-Full-Zip-Fleece-Hoodie",
      "https://images.puma.com/image/upload/f_auto,q_auto,b_rgb:fafafa,w_600,h_600/global/694709/01/mod02/fnd/IND/fmt/png/PUMA-Class-Men's-Full-Zip-Fleece-Hoodie",
      "https://images.puma.com/image/upload/f_auto,q_auto,b_rgb:fafafa,w_600,h_600/global/694709/01/mod03/fnd/IND/fmt/png/PUMA-Class-Men's-Full-Zip-Fleece-Hoodie"
    ],
    material: "Fleece; at least 50% recycled materials (PUMA product listing)",
    fit: "Regular fit",
    features: ["Adjustable drawcord hood", "Full-zip front", "Kangaroo pocket", "Ribbed cuffs and hem", "Long sleeves"],
    styleCode: "694709_01",
    sourceUrl: "https://in.puma.com/in/en/pd/puma-class-mens-full-zip-fleece-hoodie/694709",
    sizes: ["S", "M", "L", "XL"],
    stock: 0,
    active: true,
  },

  {
    name: "Nike Dri-FIT Primary Men's Training T-Shirt",
    slug: "nike-dri-fit-primary-mens-training-t-shirt",
    category: "T-Shirts",
    brand: "Nike",
    description: "Nike India listing. Soft sweat-wicking training top with underarm ventilation designed to help keep you cool during workouts. Listed by Nykaa Fashion Ltd; Nike India Private Limited is named as manufacturer/importer. Verify size and seller availability before purchase.",
    price: 2376,
    image: "https://adn-static1.nykaa.com/nykdesignstudio-images/pub/media/catalog/product/a/d/ad22b92Nike-DV9832-010_1.jpg?rnd=20200526195200&tr=w-256",
    images: ["https://adn-static1.nykaa.com/nykdesignstudio-images/pub/media/catalog/product/a/d/ad22b92Nike-DV9832-010_1.jpg?rnd=20200526195200&tr=w-256"],
    material: "Material composition not specified in the captured India listing.",
    fit: "Training top; fit details not specified in the captured listing.",
    features: ["Dri-FIT sweat-wicking technology", "Underarm ventilation", "Soft, comfortable training fabric", "Black colour"],
    styleCode: "DV9832-010",
    sourceUrl: "https://www.nike.in/nike-dri-fit-primary-men-s-training-t-shirt/p/24810378?skuId=24810136",
    sizes: ["S", "M", "L", "XL", "2XL"],
    stock: 0,
    active: true,
  },
  {
    name: "Levi's Men's Logo Boxy Fit T-Shirt",
    slug: "levis-logo-boxy-fit-t-shirt",
    category: "T-Shirts",
    brand: "Levi's",
    description: "Official Levi's India product listing. Black knitted cotton-blend T-shirt with a standard crew neck and half sleeves. The captured listing showed all sizes unavailable; KARVIO stock remains zero until supplier inventory is confirmed.",
    price: 1099,
    image: "https://levi.in/cdn/shop/files/0061C0003_01_Styleshot.jpg?v=1785758965&width=1100",
    images: [
      "https://levi.in/cdn/shop/files/0061C0003_01_Styleshot.jpg?v=1785758965&width=1100",
      "https://levi.in/cdn/shop/files/0061C0003_02_Front.jpg?v=1785758968&width=1100",
      "https://levi.in/cdn/shop/files/0061C0003_03_Back.jpg?v=1785758972&width=1100",
      "https://levi.in/cdn/shop/files/0061C0003_04_detail_20.jpg?v=1785758976&width=1100",
      "https://levi.in/cdn/shop/files/0061C0003_05_Side.jpg?v=1785758980&width=1100"
    ],
    material: "56% cotton, 44% polyester",
    fit: "Boxy fit",
    features: ["Knitted cotton-blend fabric", "Crew neck", "Half sleeves", "Machine wash cold; wash inside out"],
    styleCode: "0061C0003",
    sourceUrl: "https://levi.in/collections/tees-polos-for-men/products/mens-knitted-boxy-fit-t-shirt-0061c0003",
    sizes: ["XS", "S", "M", "L", "XL", "XXL", "3XL"],
    stock: 0,
    active: true,
  },

  {
    name: "adidas PrimeLift Graphic 1/4 Zip",
    slug: "adidas-primelift-graphic-quarter-zip",
    category: "Sweatshirts",
    brand: "adidas",
    description: "Official adidas India Performance sweatshirt listing. Quarter-zip training layer in grey; listed at ₹2,000 against ₹4,999 MRP when checked. adidas category filters identify recycled polyester for this product group; exact garment composition and fit should be confirmed on the product label before sale. Official listing indicates no exchange or returns on the offer.",
    price: 2000,
    image: "https://assets.adidas.com/images/w_383,h_383,f_auto,q_auto,fl_lossy,c_fill,g_auto/8e31385b880640f092fcc5a36a4d45e0_9366/PrimeLift_Graphic_1-4_Zip_Grey_JX1800_000_plp_model.jpg",
    images: ["https://assets.adidas.com/images/w_383,h_383,f_auto,q_auto,fl_lossy,c_fill,g_auto/8e31385b880640f092fcc5a36a4d45e0_9366/PrimeLift_Graphic_1-4_Zip_Grey_JX1800_000_plp_model.jpg"],
    material: "Recycled polyester is shown in the adidas category material filter; exact product composition not confirmed.",
    fit: "Fit details not confirmed on the accessible product listing.",
    features: ["Men's Performance collection", "Quarter-zip neckline", "Grey colour", "Training / gym layering"],
    styleCode: "JX1800",
    sourceUrl: "https://www.adidas.co.in/primelift-graphic-1-4-zip/JX1800.html",
    sizes: ["XS", "S", "M", "L", "XL", "2XL"],
    stock: 0,
    active: true,
  },
  ...buildExpansionCatalog(),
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
        update: { $setOnInsert: product },
        upsert: true,
      },
    }));

    const result = await Product.bulkWrite(operations);
    const brandOperations = products.map((product) => ({
      updateOne: {
        filter: { slug: product.slug, $or: [{ brand: "" }, { brand: null }, { brand: { $exists: false } }] },
        update: { $set: { brand: product.brand || "KARVIO Essentials" } },
      },
    }));
    const brandResult = await Product.bulkWrite(brandOperations);
    console.log(
      `Demo catalogue synced. Added: ${result.upsertedCount}; existing products kept unchanged; empty brand labels filled: ${brandResult.modifiedCount}.`
    );
  } catch (error) {
    console.error("Error syncing demo products:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedProducts();
