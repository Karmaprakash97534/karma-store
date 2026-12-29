package com.karvio.paymentservice.domain;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertNull;
import org.junit.jupiter.api.Test;

class RefundTest {
    @Test
    void createsRequestedRefundInIntegerPaise() {
        Refund refund = new Refund("pay-1", 1250L, "INR", "refund-key-1");
        assertEquals(1250L, refund.getAmountPaise());
        assertEquals(RefundStatus.REQUESTED, refund.getStatus());
    }

    @Test
    void requiresValidAmountCurrencyAndIdempotencyKey() {
        assertThrows(IllegalArgumentException.class, () -> new Refund("pay-1", 0, "INR", "key"));
        assertThrows(IllegalArgumentException.class, () -> new Refund("pay-1", 100, "USD", "key"));
        assertThrows(IllegalArgumentException.class, () -> new Refund("pay-1", 100, "INR", " "));
        assertThrows(IllegalArgumentException.class, () -> new Refund("pay-1", 100, "INR", "x".repeat(129)));
    }

    @Test
    void onlyProcessingRefundWithProviderReferenceCanSucceed() {
        Refund refund = new Refund("pay-1", 1250L, "INR", "refund-key-1");
        assertThrows(IllegalStateException.class, refund::markSucceeded);
        refund.markProcessing();
        assertThrows(IllegalStateException.class, refund::markSucceeded);
        refund.attachProviderRefundId("rfnd_123");
        refund.markSucceeded();
        assertEquals(RefundStatus.SUCCEEDED, refund.getStatus());
        assertThrows(IllegalStateException.class, refund::markFailed);
    }

    @Test
    void failedRefundCannotBeBlindlyRetried() {
        Refund refund = new Refund("pay-1", 1250L, "INR", "refund-key-1");
        refund.markProcessing();
        refund.markFailed("provider temporarily unavailable");
        assertEquals(RefundStatus.FAILED, refund.getStatus());
        assertThrows(IllegalStateException.class, refund::markProcessing);
        assertEquals(RefundStatus.FAILED, refund.getStatus());
        assertNull(refund.getFailureReason());
    }

    @Test
    void providerRefundReferenceCannotBeReplaced() {
        Refund refund = new Refund("pay-1", 1250L, "INR", "refund-key-1");
        refund.attachProviderRefundId("rfnd_123");
        assertThrows(IllegalStateException.class, () -> refund.attachProviderRefundId("rfnd_other"));
    }

    @Test
    void failureReasonIsBounded() {
        Refund refund = new Refund("pay-1", 1250L, "INR", "refund-key-1");
        refund.markProcessing();
        refund.markFailed("x".repeat(700));
        assertEquals(500, refund.getFailureReason().length());
    }
}
