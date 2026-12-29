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

    /** Atomically records a verified event and its exact raw payload. */
    public boolean recordIfNew(String eventId, String eventType, String rawPayload) {
        try {
            repository.save(new PaymentWebhookEvent(eventId, eventType, rawPayload, Instant.now()));
            return true;
        } catch (DuplicateKeyException duplicate) {
            return false;
        }
    }

    /** Returns at most one event claimed atomically by this worker instance. */
    public Optional<PaymentWebhookEvent> claimNextDue() {
        return repository.claimNextDue(Instant.now(), CLAIM_LEASE, MAX_PROCESSING_ATTEMPTS);
    }
}
