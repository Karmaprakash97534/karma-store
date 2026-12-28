export function normalizeBrand(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .trim()
    .replace(/\\s+/g, " ")
    .toLocaleLowerCase("en");
}

export function getAvailableBrands(directoryBrands = [], products = []) {
  const candidates = [
    ...(Array.isArray(directoryBrands) ? directoryBrands : []),
    ...(Array.isArray(products) ? products.map((product) => product?.brand) : []),
  ];
  const seen = new Set();
  const brands = [];

  for (const candidate of candidates) {
    const name = String(candidate ?? "").trim().replace(/\\s+/g, " ");
    const key = normalizeBrand(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    brands.push(name);
  }

  return brands.sort((a, b) => a.localeCompare(b));
}
