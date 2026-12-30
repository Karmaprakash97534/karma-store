"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { getCaptureAttemptStatus, applyPaymentEvent } = require("./paymentState");

test("keeps an unexpired created attempt eligible for capture", () => {
  const now = new Date("2026-12-31T10:00:00.000Z");
  assert.equal(getCaptureAttemptStatus({
    status: "CREATED",
    expiresAt: new Date("2026-12-31T10:15:00.000Z"),
    orderStatus: "Pending",
    now,
  }), "CREATED");
});

test("classifies a created attempt past its expiry as expired", () => {
  const now = new Date("2026-12-31T10:16:00.000Z");
  const status = getCaptureAttemptStatus({
    status: "CREATED",
    expiresAt: new Date("2026-12-31T10:15:00.000Z"),
    orderStatus: "Pending",
    now,
  });
  assert.equal(status, "EXPIRED");
  const transition = applyPaymentEvent(
    { status, webhookEventIds: [] },
    { id: "evt_expired_capture", event: "payment.captured" }
  );
  assert.equal(transition.status, "REFUND_PENDING");
  assert.equal(transition.reconciliationRequired, true);
});

test("classifies capture for a cancelled order as cancelled", () => {
  assert.equal(getCaptureAttemptStatus({
    status: "AUTHORIZED",
    expiresAt: new Date("2027-01-01T00:00:00.000Z"),
    orderStatus: "Cancelled",
    now: new Date("2026-12-31T10:00:00.000Z"),
  }), "CANCELLED");
});

test("does not reclassify already captured or refund-pending attempts", () => {
  for (const status of ["CAPTURED", "REFUND_PENDING", "REFUNDED", "FAILED", "EXPIRED"]) {
    assert.equal(getCaptureAttemptStatus({
      status,
      expiresAt: new Date("2020-01-01T00:00:00.000Z"),
      orderStatus: "Cancelled",
      now: new Date("2026-12-31T10:00:00.000Z"),
    }), status);
  }
});
