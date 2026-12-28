const ALLOWED_TRANSITIONS = Object.freeze({
  Pending: new Set(["Confirmed", "Cancelled"]),
  Confirmed: new Set(["Shipped", "Cancelled"]),
  Shipped: new Set(["Delivered"]),
  Delivered: new Set(),
  Cancelled: new Set(),
});

function canTransitionOrderStatus(currentStatus, nextStatus) {
  if (!Object.hasOwn(ALLOWED_TRANSITIONS, currentStatus)) return false;
  if (!Object.hasOwn(ALLOWED_TRANSITIONS, nextStatus)) return false;
  return currentStatus === nextStatus || ALLOWED_TRANSITIONS[currentStatus].has(nextStatus);
}

module.exports = { canTransitionOrderStatus };
