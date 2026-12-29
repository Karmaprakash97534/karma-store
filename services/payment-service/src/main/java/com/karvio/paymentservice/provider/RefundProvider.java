package com.karvio.paymentservice.provider;

/**
 * Provider boundary for refunds. Implementations must send the request's stable
 * idempotency key and must never silently generate a new key for the same operation.
 * This port is not invoked by a scheduler or controller in the current rollout.
 */
public interface RefundProvider {
    /**
     * Creates a refund or safely retrieves the original result by replaying the
     * exact same provider request with its original idempotency key.
     */
    RefundProviderResult createOrGetRefund(RefundProviderRequest request);

    /** Fetches a known provider refund for reconciliation. */
    RefundProviderResult fetchRefund(String providerRefundId);
}
