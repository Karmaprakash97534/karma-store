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

module.exports = { canTransitionQuoteStatus, transitions };
