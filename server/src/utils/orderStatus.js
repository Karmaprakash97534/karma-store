"use strict";

const NEXT_ORDER_STATUSES = Object.freeze({
  Pending: Object.freeze(["Confirmed", "Cancelled"]),
  Confirmed: Object.freeze(["Shipped", "Cancelled"]),
  Shipped: Object.freeze(["Delivered"]),
  Delivered: Object.freeze([]),
  Cancelled: Object.freeze([]),
});

function canTransitionOrderStatus(currentStatus, nextStatus) {
  if (currentStatus === nextStatus) return true;
  return Boolean(NEXT_ORDER_STATUSES[currentStatus]?.includes(nextStatus));
}

module.exports = { canTransitionOrderStatus, NEXT_ORDER_STATUSES };
