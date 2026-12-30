const transitions = Object.freeze({
  Pending: ["Contacted", "Declined"],
  Contacted: ["Quoted", "Declined"],
  Quoted: ["Accepted", "Declined"],
  Accepted: [],
  Declined: [],
});

function canTransitionQuoteStatus(currentStatus, nextStatus) {
  return Object.prototype.hasOwnProperty.call(transitions, currentStatus) &&
    transitions[currentStatus].includes(nextStatus);
}

function buildQuoteStatusUpdate(status, {
  currentStatus,
  sellerNote,
  quotedUnitPrice,
  adminId,
  reviewedAt,
}) {
  const set = {
    status,
    sellerNote,
    reviewedByAdminId: String(adminId),
    reviewedAt,
  };
  // Only setting a price when the quote is first issued preserves it when
  // the buyer later accepts or declines the quoted offer.
  if (status === "Quoted") set.quotedUnitPrice = quotedUnitPrice;
  const historyEntry = {
    fromStatus: currentStatus,
    toStatus: status,
    changedByAdminId: String(adminId),
    note: sellerNote,
    quotedUnitPrice: status === "Quoted" ? quotedUnitPrice : null,
    changedAt: reviewedAt,
  };
  return { $set: set, $push: { statusHistory: historyEntry } };
}

module.exports = { canTransitionQuoteStatus, buildQuoteStatusUpdate, transitions };
