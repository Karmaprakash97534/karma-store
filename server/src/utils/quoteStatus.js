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

function buildQuoteStatusUpdate(status, { sellerNote, quotedUnitPrice, adminId, reviewedAt }) {
  const set = {
    status,
    sellerNote,
    reviewedByAdminId: String(adminId),
    reviewedAt,
  };
  // Only setting a price when the quote is first issued preserves it when
  // the buyer later accepts or declines the quoted offer.
  if (status === "Quoted") set.quotedUnitPrice = quotedUnitPrice;
  return { $set: set };
}

module.exports = { canTransitionQuoteStatus, buildQuoteStatusUpdate, transitions };
