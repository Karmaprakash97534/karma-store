const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
const mongoose = require("mongoose");
const Product = require("./models/Product");
const BrandRegistry = require("./models/BrandRegistry");
const { summarizeCatalogue } = require("./utils/catalogueAudit");

async function auditCatalogue() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is required. Configure server/.env before running the read-only audit.");
  }

  try {
    await mongoose.connect(process.env.MONGODB_URI, {
      readPreference: "primaryPreferred",
    });

    const [products, registry] = await Promise.all([
      Product.find({}).select("name slug brand image active").lean(),
      BrandRegistry.find({}).select("name normalizedName verificationStatus evidenceUrl").lean(),
    ]);
    const report = summarizeCatalogue(products, registry);
    const strict = process.argv.includes("--strict");

    console.log(JSON.stringify({
      auditType: "read-only",
      generatedAt: new Date().toISOString(),
      databaseWrites: false,
      ...report,
    }, null, 2));

    if (strict && (
      report.missingBrandCount > 0 ||
      report.missingImageCount > 0 ||
      report.placeholderImageCount > 0 ||
      report.unverifiedBrandCount > 0 ||
      report.unclassifiedCategoryCount > 0 ||
      report.remainingToTarget > 0
    )) {
      process.exitCode = 2;
    }
  } finally {
    await mongoose.disconnect();
  }
}

auditCatalogue().catch((error) => {
  console.error("Catalogue audit failed:", error.message);
  process.exitCode = 1;
});
