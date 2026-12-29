import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.argv[2] || "client/dist");
const forbiddenHosts = [
  "karma-store-mansi.onrender.com",
];
const matches = [];

async function scan(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(`Build directory not found: ${directory}. Run the frontend build first.`);
    }
    throw error;
  }

  for (const entry of entries) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await scan(file);
    } else if (entry.isFile()) {
      const content = await readFile(file, "utf8");
      for (const host of forbiddenHosts) {
        if (content.includes(host)) matches.push({ file, host });
      }
    }
  }
}

try {
  await scan(root);
  if (matches.length) {
    console.error("Production bundle contains a retired KARVIO API hostname:");
    for (const match of matches) console.error(`- ${match.file}: ${match.host}`);
    process.exitCode = 1;
  } else {
    console.log("Production bundle API hostname check passed.");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
