const fs = require("node:fs");
const path = require("node:path");
const { buildCatalogueImportPlan } = require("./utils/catalogueImportPlan");
const { parseCatalogueCsv } = require("./utils/catalogueCsv");

const inputPath = process.argv[2];
if (!inputPath) {
  console.error("Usage: npm run catalogue:plan -- <path-to-import.json|csv>");
  process.exitCode = 1;
} else {
  try {
    const resolvedPath = path.resolve(process.cwd(), inputPath);
    const source = fs.readFileSync(resolvedPath, "utf8");
    const extension = path.extname(resolvedPath).toLowerCase();
    const rows = extension === ".csv"
      ? parseCatalogueCsv(source)
      : extension === ".json"
        ? JSON.parse(source)
        : (() => { throw new Error("Import file must use .csv or .json extension."); })();
    const report = buildCatalogueImportPlan(rows);
    console.log(JSON.stringify(report, null, 2));
    if (report.needsReview > 0) process.exitCode = 2;
  } catch (error) {
    console.error("Catalogue import preview failed:", error.message);
    process.exitCode = 1;
  }
}
