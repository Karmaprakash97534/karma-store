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

const TERMINAL_UNPAID_STATUSES = new Set(["FAILED", "CANCELLED", "EXPIRED"]);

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

// Expired CREATED/AUTHORIZED attempts must be treated as terminal before a
// delayed capture is evaluated. A cancelled order is terminal regardless of TTL.
function getCaptureAttemptStatus({ status, expiresAt, orderStatus, now = new Date() }) {
  if (!["CREATED", "AUTHORIZED"].includes(status)) return status;
  if (orderStatus === "Cancelled") return "CANCELLED";
  if (expiresAt && new Date(expiresAt).getTime() <= new Date(now).getTime()) return "EXPIRED";
  return status;
}

// Only an unexpired CREATED attempt with a linked provider order can be reused.
// AUTHORIZED and terminal attempts must not reopen the hosted checkout.
function canReuseCheckoutAttempt({ status, expiresAt, razorpayOrderId, now = new Date() }) {
  return status === "CREATED" && typeof razorpayOrderId === "string" &&
    /^order_[A-Za-z0-9]+$/.test(razorpayOrderId) && expiresAt != null &&
    new Date(expiresAt).getTime() > new Date(now).getTime();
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

  // A provider-confirmed capture after a locally terminal attempt is real money,
  // not a stale event to discard. Move it into a durable reconciliation queue;
  // never mark the order fulfilled from this branch.
  if (event.event === "payment.captured" && TERMINAL_UNPAID_STATUSES.has(attempt.status)) {
    return {
      accepted: true,
      duplicate: false,
      status: "REFUND_PENDING",
      reconciliationRequired: true,
      webhookEventIds: [...attempt.webhookEventIds, eventId],
    };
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

module.exports = { canTransitionPayment, resolveRazorpayEvent, getCaptureAttemptStatus, canReuseCheckoutAttempt, applyPaymentEvent };
