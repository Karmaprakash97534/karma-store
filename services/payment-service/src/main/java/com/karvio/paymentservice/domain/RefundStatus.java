package com.karvio.paymentservice.domain;

/** Local lifecycle for a refund request; provider execution is deliberately separate. */
public enum RefundStatus {
    REQUESTED,
    PROCESSING,
    RECONCILIATION_REQUIRED,
    SUCCEEDED,
    FAILED
}
