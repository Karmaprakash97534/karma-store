package com.karvio.paymentservice.repository;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import com.karvio.paymentservice.domain.PaymentWebhookEvent;

public interface PaymentWebhookEventClaimRepository {
    Optional<PaymentWebhookEvent> claimNextDue(Instant now, Duration lease, int maxAttempts);
    boolean markProcessed(String eventId, String claimToken, Instant processedAt);
    boolean markRetryableFailure(String eventId, String claimToken, String error, Instant nextAttemptAt);
    boolean markDeadLetter(String eventId, String claimToken, String error);
}
