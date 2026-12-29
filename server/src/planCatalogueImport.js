const fs = require("node:fs");
const path = require("node:path");
const { buildCatalogueImportPlan } = require("./utils/catalogueImportPlan");

const inputPath = process.argv[2];
if (!inputPath) {
  console.error("Usage: npm run catalogue:plan -- <path-to-import.json>");
  process.exitCode = 1;
} else {
  try {
    const resolvedPath = path.resolve(process.cwd(), inputPath);
    const rows = JSON.parse(fs.readFileSync(resolvedPath, "utf8"));
    const report = buildCatalogueImportPlan(rows);
    console.log(JSON.stringify(report, null, 2));
    if (report.needsReview > 0) process.exitCode = 2;
  } catch (error) {
    console.error("Catalogue import preview failed:", error.message);
    process.exitCode = 1;
  }
}
