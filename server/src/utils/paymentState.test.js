"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  canTransitionPayment,
  resolveRazorpayEvent,
  getCaptureAttemptStatus,
  canReuseCheckoutAttempt,
  applyPaymentEvent,
} = require("../utils/paymentState");

test("allows only forward payment lifecycle transitions", () => {
  assert.equal(canTransitionPayment("CREATED", "AUTHORIZED"), true);
  assert.equal(canTransitionPayment("AUTHORIZED", "CAPTURED"), true);
  assert.equal(canTransitionPayment("CAPTURED", "REFUND_PENDING"), true);
  assert.equal(canTransitionPayment("REFUND_PENDING", "REFUNDED"), true);
  assert.equal(canTransitionPayment("CAPTURED", "FAILED"), false);
  assert.equal(canTransitionPayment("REFUNDED", "CAPTURED"), false);
  assert.equal(canTransitionPayment("UNKNOWN", "CAPTURED"), false);
});

test("maps supported Razorpay events and ignores unknown events", () => {
  assert.equal(resolveRazorpayEvent("payment.captured"), "CAPTURED");
  assert.equal(resolveRazorpayEvent("payment.failed"), "FAILED");
  assert.equal(resolveRazorpayEvent("unknown.event"), null);
});

test("accepts first valid webhook and returns event ID for atomic persistence", () => {
  const result = applyPaymentEvent(
    { status: "AUTHORIZED", webhookEventIds: [] },
    { id: "evt_123", event: "payment.captured" }
  );
  assert.equal(result.accepted, true);
  assert.equal(result.status, "CAPTURED");
  assert.deepEqual(result.webhookEventIds, ["evt_123"]);
});

test("detects duplicate webhook event IDs", () => {
  const result = applyPaymentEvent(
    { status: "CAPTURED", webhookEventIds: ["evt_123"] },
    { id: "evt_123", event: "payment.captured" }
  );
  assert.equal(result.accepted, false);
  assert.equal(result.duplicate, true);
  assert.equal(result.status, "CAPTURED");
});

test("does not allow a late failed event to downgrade a captured payment", () => {
  const result = applyPaymentEvent(
    { status: "CAPTURED", webhookEventIds: [] },
    { id: "evt_late_failure", event: "payment.failed" }
  );
  assert.equal(result.accepted, false);
  assert.equal(result.conflict, true);
  assert.equal(result.status, "CAPTURED");
});

test("rejects malformed webhook envelopes", () => {
  assert.throws(() => applyPaymentEvent(null, { id: "evt", event: "payment.captured" }), TypeError);
  assert.throws(() => applyPaymentEvent({ status: "CREATED", webhookEventIds: [] }, { event: "payment.captured" }), TypeError);
});

test("accepts a captured payment when the authorized webhook arrives late", () => {
  const result = applyPaymentEvent(
    { status: "CREATED", webhookEventIds: [] },
    { id: "evt_captured_first", event: "payment.captured" }
  );
  assert.equal(result.accepted, true);
  assert.equal(result.status, "CAPTURED");
});


test("routes a captured payment after expiry to refund reconciliation", () => {
  const result = applyPaymentEvent(
    { status: "EXPIRED", webhookEventIds: [] },
    { id: "evt_late_capture", event: "payment.captured" }
  );
  assert.equal(result.accepted, true);
  assert.equal(result.status, "REFUND_PENDING");
  assert.equal(result.reconciliationRequired, true);
  assert.deepEqual(result.webhookEventIds, ["evt_late_capture"]);
});

test("routes a captured payment after cancellation to refund reconciliation", () => {
  const result = applyPaymentEvent(
    { status: "CANCELLED", webhookEventIds: [] },
    { id: "evt_cancelled_capture", event: "payment.captured" }
  );
  assert.equal(result.accepted, true);
  assert.equal(result.status, "REFUND_PENDING");
  assert.equal(result.reconciliationRequired, true);
});

test("does not treat a late failed event as a capture reconciliation", () => {
  const result = applyPaymentEvent(
    { status: "EXPIRED", webhookEventIds: [] },
    { id: "evt_late_failure_after_expiry", event: "payment.failed" }
  );
  assert.equal(result.accepted, false);
  assert.equal(result.conflict, true);
  assert.equal(result.status, "EXPIRED");
});


test("marks an elapsed CREATED attempt expired before processing a delayed capture", () => {
  const now = new Date("2027-01-02T12:00:00.000Z");
  assert.equal(getCaptureAttemptStatus({
    status: "CREATED",
    expiresAt: new Date("2027-01-02T11:59:59.000Z"),
    orderStatus: "Pending",
    now,
  }), "EXPIRED");
});

test("keeps an unexpired CREATED attempt eligible for capture", () => {
  const now = new Date("2027-01-02T12:00:00.000Z");
  assert.equal(getCaptureAttemptStatus({
    status: "CREATED",
    expiresAt: new Date("2027-01-02T12:00:01.000Z"),
    orderStatus: "Pending",
    now,
  }), "CREATED");
});

test("marks a cancelled order terminal even when the payment attempt TTL remains", () => {
  assert.equal(getCaptureAttemptStatus({
    status: "AUTHORIZED",
    expiresAt: new Date("2027-01-02T13:00:00.000Z"),
    orderStatus: "Cancelled",
    now: new Date("2027-01-02T12:00:00.000Z"),
  }), "CANCELLED");
});

test("does not overwrite already terminal or captured attempt states", () => {
  const now = new Date("2027-01-02T12:00:00.000Z");
  for (const status of ["CAPTURED", "FAILED", "CANCELLED", "EXPIRED", "REFUND_PENDING", "REFUNDED"]) {
    assert.equal(getCaptureAttemptStatus({
      status,
      expiresAt: new Date("2027-01-02T11:00:00.000Z"),
      orderStatus: "Pending",
      now,
    }), status);
  }
});


test("reuses only a linked, unexpired CREATED checkout attempt", () => {
  const now = new Date("2027-01-02T12:00:00.000Z");
  const base = { status: "CREATED", razorpayOrderId: "order_123ABC", expiresAt: new Date("2027-01-02T12:01:00.000Z"), now };
  assert.equal(canReuseCheckoutAttempt(base), true);
  assert.equal(canReuseCheckoutAttempt({ ...base, expiresAt: new Date("2027-01-02T11:59:00.000Z") }), false);
  assert.equal(canReuseCheckoutAttempt({ ...base, status: "AUTHORIZED" }), false);
  assert.equal(canReuseCheckoutAttempt({ ...base, status: "CAPTURED" }), false);
  assert.equal(canReuseCheckoutAttempt({ ...base, status: "EXPIRED" }), false);
  assert.equal(canReuseCheckoutAttempt({ ...base, razorpayOrderId: null }), false);
});
