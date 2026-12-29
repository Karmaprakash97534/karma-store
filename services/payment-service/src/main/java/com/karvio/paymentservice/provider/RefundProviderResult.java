package com.karvio.paymentservice.provider;

/** Normalized provider result; never equate PENDING with a completed customer refund. */
public record RefundProviderResult(String providerRefundId, RefundProviderStatus status) {
    public RefundProviderResult {
        if (providerRefundId == null || providerRefundId.isBlank()) {
            throw new IllegalArgumentException("providerRefundId is required");
        }
        if (status == null) {
            throw new IllegalArgumentException("status is required");
        }
    }
}
