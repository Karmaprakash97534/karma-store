package com.karvio.paymentservice.service;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import com.karvio.paymentservice.domain.PaymentWebhookEvent;
import com.karvio.paymentservice.repository.PaymentWebhookEventRepository;

@Service
public class PaymentWebhookService {
    private static final int MAX_PROCESSING_ATTEMPTS = 8;
    private static final Duration CLAIM_LEASE = Duration.ofMinutes(2);
    private final PaymentWebhookEventRepository repository;

    public PaymentWebhookService(PaymentWebhookEventRepository repository) {
        this.repository = repository;
    }

    public boolean recordIfNew(String eventId, String eventType, String rawPayload) {
        try {
            repository.save(new PaymentWebhookEvent(eventId, eventType, rawPayload, Instant.now()));
            return true;
        } catch (DuplicateKeyException duplicate) {
            return false;
        }
    }

    public Optional<PaymentWebhookEvent> claimNextDue() {
        return repository.claimNextDue(Instant.now(), CLAIM_LEASE, MAX_PROCESSING_ATTEMPTS);
    }

    /** Completion is fenced by the unique token returned by the atomic claim. */
    public boolean markProcessed(String eventId, String claimToken) {
        return repository.markProcessed(eventId, claimToken, Instant.now());
    }

    public boolean markRetryableFailure(String eventId, String claimToken, String error, Instant nextAttemptAt) {
        return repository.markRetryableFailure(eventId, claimToken, error, nextAttemptAt);
    }

    public boolean markDeadLetter(String eventId, String claimToken, String error) {
        return repository.markDeadLetter(eventId, claimToken, error);
    }

    /**
     * Routes a failed processing attempt to retry or dead-letter based on the
     * attempt count returned by the atomic claim. This closes the final-attempt
     * gap where an event could otherwise remain permanently RETRYABLE_FAILURE.
     */
    public boolean handleFailure(PaymentWebhookEvent event, String error, Instant nextAttemptAt) {
        if (event == null) throw new IllegalArgumentException("event is required");
        if (error == null || error.isBlank()) throw new IllegalArgumentException("error is required");
        if (event.getProcessingAttempts() >= MAX_PROCESSING_ATTEMPTS) {
            return markDeadLetter(event.getEventId(), event.getClaimToken(), error);
        }
        if (nextAttemptAt == null) throw new IllegalArgumentException("nextAttemptAt is required");
        return markRetryableFailure(event.getEventId(), event.getClaimToken(), error, nextAttemptAt);
    }
}
