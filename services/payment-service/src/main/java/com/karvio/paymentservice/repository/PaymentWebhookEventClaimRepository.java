package com.karvio.paymentservice.repository;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import com.karvio.paymentservice.domain.PaymentWebhookEvent;

public interface PaymentWebhookEventClaimRepository {
    Optional<PaymentWebhookEvent> claimNextDue(Instant now, Duration lease, int maxAttempts);
}
