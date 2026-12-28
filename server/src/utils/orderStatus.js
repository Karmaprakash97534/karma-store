const ORDER_STATUS_TRANSITIONS = Object.freeze({
  Pending: new Set(["Confirmed", "Cancelled"]),
  Confirmed: new Set(["Shipped", "Cancelled"]),
  Shipped: new Set(["Delivered"]),
  Delivered: new Set(),
  Cancelled: new Set(),
});

function canTransitionOrderStatus(currentStatus, nextStatus) {
  if (currentStatus === nextStatus) return true;
  return Boolean(ORDER_STATUS_TRANSITIONS[currentStatus]?.has(nextStatus));
}

module.exports = { canTransitionOrderStatus, ORDER_STATUS_TRANSITIONS };
