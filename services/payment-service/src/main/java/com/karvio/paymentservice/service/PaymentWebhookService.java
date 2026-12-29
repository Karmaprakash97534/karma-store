package com.karvio.paymentservice.service;

import java.time.Instant;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import com.karvio.paymentservice.domain.PaymentWebhookEvent;
import com.karvio.paymentservice.repository.PaymentWebhookEventRepository;

@Service
public class PaymentWebhookService {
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
}
