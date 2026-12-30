/**
 * Parse RFC-4180-style CSV text for a non-mutating catalogue import preview.
 * Supports quoted commas, escaped quotes, and line breaks inside quoted cells.
 */
function parseCatalogueCsv(source) {
  if (typeof source !== "string") throw new TypeError("CSV input must be text.");
  const input = source.replace(/^\\uFEFF/, "");
  const rows = [];
  let row = [], field = "", quoted = false, justClosedQuote = false;

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') { field += '"'; i += 1; }
        else { quoted = false; justClosedQuote = true; }
      } else field += char;
      continue;
    }
    if (justClosedQuote && char !== "," && char !== "\\r" && char !== "\\n" && char !== " " && char !== "\\t") {
      throw new Error("Unexpected character after a closing CSV quote.");
    }
    if (char === '"' && field.length === 0) { quoted = true; justClosedQuote = false; }
    else if (char === ",") { row.push(field.trim()); field = ""; justClosedQuote = false; }
    else if (char === "\\n" || char === "\\r") {
      if (char === "\\r" && input[i + 1] === "\\n") i += 1;
      row.push(field.trim()); field = ""; justClosedQuote = false;
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
    } else if (!justClosedQuote || (char !== " " && char !== "\\t")) field += char;
  }
  if (quoted) throw new Error("CSV contains an unterminated quoted field.");
  row.push(field.trim());
  if (row.some((cell) => cell !== "")) rows.push(row);
  if (!rows.length) throw new Error("CSV file is empty.");

  const headers = rows.shift().map((header) => header.trim());
  if (headers.some((header) => !header)) throw new Error("CSV headers must not be blank.");
  const normalized = headers.map((header) => header.toLowerCase());
  if (new Set(normalized).size !== normalized.length) throw new Error("CSV contains duplicate column headers.");
  const required = ["name", "category", "price", "stock", "image", "assetpermissionevidenceurl"];
  const missing = required.filter((header) => !normalized.includes(header));
  if (missing.length) throw new Error("CSV is missing required columns: " + missing.join(", "));

  return rows.map((cells, index) => {
    if (cells.length !== headers.length) {
      throw new Error("CSV row " + (index + 2) + " has " + cells.length + " cells; expected " + headers.length + ".");
    }
    return Object.fromEntries(headers.map((header, column) => [header, cells[column]]));
  });
}

module.exports = { parseCatalogueCsv };
