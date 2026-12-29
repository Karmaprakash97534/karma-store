package com.karvio.paymentservice.repository;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import com.karvio.paymentservice.domain.Refund;

/** Atomic lease claims for refund execution; every terminal update is fenced by its claim token. */
public interface RefundClaimRepository {
    Optional<Refund> claimNextDue(Instant now, Duration lease, int maxAttempts);
    boolean attachProviderRefundId(String refundId, String claimToken, String providerRefundId, Instant updatedAt);
    boolean scheduleReconciliation(String refundId, String claimToken, Instant nextAttemptAt, Instant updatedAt);
    boolean markSucceeded(String refundId, String claimToken, Instant updatedAt);
    boolean markFailed(String refundId, String claimToken, String reason, Instant updatedAt);
}
