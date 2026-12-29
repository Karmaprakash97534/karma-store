package com.karvio.paymentservice.provider;

/** Provider lifecycle is kept distinct from KARVIO's internal refund lifecycle. */
public enum RefundProviderStatus {
    PENDING,
    PROCESSED,
    FAILED
}
