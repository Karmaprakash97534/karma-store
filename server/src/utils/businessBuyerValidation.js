function normalizeGstin(value) {
  const gstin = String(value || "").trim().toUpperCase();
  if (!gstin) return "";
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin) ? gstin : null;
}

function normalizePurchaseOrderReference(value) {
  const reference = String(value || "").trim();
  if (reference.length > 80) return null;
  return reference;
}

module.exports = { normalizeGstin, normalizePurchaseOrderReference };
