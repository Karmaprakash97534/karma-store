package com.karvio.paymentservice.repository;

public interface PaymentAttemptClaimRepository {
    boolean claimProviderOrderCreation(String paymentId);
}
