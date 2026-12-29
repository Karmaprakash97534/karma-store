function normalizeBrandDisplayName(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ");
}

module.exports = { normalizeBrandDisplayName };
