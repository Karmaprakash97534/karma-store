const fs = require("node:fs");
const path = require("node:path");
const { auditProductImages } = require("./utils/productImageAudit");

const inputPath = process.argv[2];
if (!inputPath) {
  console.error("Usage: npm run audit:product-images -- <catalogue.json>");
  process.exit(2);
}

try {
  const absolutePath = path.resolve(process.cwd(), inputPath);
  const parsed = JSON.parse(fs.readFileSync(absolutePath, "utf8"));
  const products = Array.isArray(parsed) ? parsed : parsed.products;
  if (!Array.isArray(products)) throw new Error("Input must be an array or an object with a products array.");
  const report = auditProductImages(products);
  process.stdout.write(JSON.stringify(report, null, 2) + "\\n");
  if (report.issueCount > 0) process.exitCode = 1;
} catch (error) {
  console.error("Image audit failed:", error.message);
  process.exit(2);
}
