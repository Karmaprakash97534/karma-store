package com.karvio.paymentservice.provider;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import org.junit.jupiter.api.Test;

class RefundProviderContractTest {
    @Test
    void derivesStableProviderIdempotencyKeyFromRefundOperation() {
        RefundProviderRequest first = RefundProviderRequest.forRefund("refund-operation-123",
                "pay_provider_123", 2500L, "INR");
        RefundProviderRequest retry = RefundProviderRequest.forRefund("refund-operation-123",
                "pay_provider_123", 2500L, "INR");

        assertEquals(first.idempotencyKey(), retry.idempotencyKey());
        assertEquals(first, retry);
        assertEquals(78, first.idempotencyKey().length());
        assertEquals(true, first.idempotencyKey().matches("[A-Za-z0-9_-]{10,128}"));
    }

    @Test
    void differentRefundOperationsReceiveDifferentProviderKeys() {
        RefundProviderRequest first = RefundProviderRequest.forRefund("refund-operation-123",
                "pay_provider_123", 2500L, "INR");
        RefundProviderRequest second = RefundProviderRequest.forRefund("refund-operation-456",
                "pay_provider_123", 2500L, "INR");

        assertNotEquals(first.idempotencyKey(), second.idempotencyKey());
    }

    @Test
    void rejectsInvalidProviderCommandsAndKeySubstitution() {
        assertThrows(IllegalArgumentException.class, () ->
                RefundProviderRequest.forRefund("refund-operation-123", " ", 2500L, "INR"));
        assertThrows(IllegalArgumentException.class, () ->
                RefundProviderRequest.forRefund("refund-operation-123", "pay_provider_123", 0L, "INR"));
        assertThrows(IllegalArgumentException.class, () ->
                RefundProviderRequest.forRefund("refund-operation-123", "pay_provider_123", 2500L, "USD"));
        assertThrows(IllegalArgumentException.class, () ->
                new RefundProviderRequest("refund-operation-123", "pay_provider_123",
                        2500L, "INR", "caller-controlled-key"));
    }

    @Test
    void normalizedProviderResultRequiresReferenceAndStatus() {
        assertThrows(IllegalArgumentException.class, () ->
                new RefundProviderResult(" ", RefundProviderStatus.PENDING));
        assertThrows(IllegalArgumentException.class, () ->
                new RefundProviderResult("rfnd_123", null));
        assertEquals(RefundProviderStatus.PROCESSED,
                new RefundProviderResult("rfnd_123", RefundProviderStatus.PROCESSED).status());
    }
}
