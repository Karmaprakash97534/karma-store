const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
const mongoose = require("mongoose");
const Product = require("./models/Product");
const { buildDemoProducts } = require("./demoCatalogue");

async function importDemoCatalogue() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI missing. Configure the server environment first.");
  }

  const products = buildDemoProducts();
  if (products.length !== 500) {
    throw new Error(`Expected exactly 500 demo products, received ${products.length}`);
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
    const result = await Product.bulkWrite(operations, { ordered: false });
    console.log(JSON.stringify({
      requested: products.length,
      inserted: result.upsertedCount,
      alreadyPresent: products.length - result.upsertedCount,
      status: "Demo products are inactive and pending review; existing products were not overwritten.",
    }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  importDemoCatalogue().catch((error) => {
    console.error("Demo catalogue import failed:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { importDemoCatalogue };
