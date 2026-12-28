"use strict";

const TRANSITIONS = Object.freeze({
  CREATED: new Set(["AUTHORIZED", "CAPTURED", "FAILED", "CANCELLED", "EXPIRED"]),
  AUTHORIZED: new Set(["CAPTURED", "FAILED", "REFUND_PENDING"]),
  CAPTURED: new Set(["REFUND_PENDING"]),
  FAILED: new Set(),
  CANCELLED: new Set(),
  EXPIRED: new Set(),
  REFUND_PENDING: new Set(["REFUNDED"]),
  REFUNDED: new Set(),
});

const RAZORPAY_EVENT_STATUS = Object.freeze({
  "payment.authorized": "AUTHORIZED",
  "payment.captured": "CAPTURED",
  "payment.failed": "FAILED",
  "refund.created": "REFUND_PENDING",
  "refund.processed": "REFUNDED",
});

function canTransitionPayment(currentStatus, nextStatus) {
  return Boolean(TRANSITIONS[currentStatus]?.has(nextStatus));
}

function resolveRazorpayEvent(eventName) {
  return RAZORPAY_EVENT_STATUS[eventName] || null;
}

function applyPaymentEvent(attempt, event) {
  if (!attempt || !Array.isArray(attempt.webhookEventIds)) {
    throw new TypeError("A payment attempt with webhookEventIds is required.");
  }
  if (!event || typeof event.id !== "string" || !event.id.trim()) {
    throw new TypeError("A provider webhook event ID is required.");
  }
  const eventId = event.id.trim();
  if (attempt.webhookEventIds.includes(eventId)) {
    return { accepted: false, duplicate: true, status: attempt.status };
  }
  const nextStatus = resolveRazorpayEvent(event.event);
  if (!nextStatus) {
    return { accepted: false, duplicate: false, ignored: true, status: attempt.status };
  }
  if (!canTransitionPayment(attempt.status, nextStatus)) {
    return { accepted: false, duplicate: false, conflict: true, status: attempt.status };
  }
  return {
    accepted: true,
    duplicate: false,
    status: nextStatus,
    webhookEventIds: [...attempt.webhookEventIds, eventId],
  };
}

module.exports = { canTransitionPayment, resolveRazorpayEvent, applyPaymentEvent };
