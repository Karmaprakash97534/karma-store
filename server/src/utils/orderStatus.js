"use strict";

const transitions = Object.freeze({
  Confirmed: ["Pending"],
  Shipped: ["Confirmed"],
  Delivered: ["Shipped"],
  Cancelled: ["Pending", "Confirmed"],
});

function allowedPreviousStatuses(nextStatus) {
  return Object.prototype.hasOwnProperty.call(transitions, nextStatus)
    ? transitions[nextStatus]
    : null;
}

module.exports = { allowedPreviousStatuses };
