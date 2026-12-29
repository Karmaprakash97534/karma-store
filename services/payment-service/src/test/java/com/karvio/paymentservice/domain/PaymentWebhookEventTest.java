package com.karvio.paymentservice.domain;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.Instant;
import org.junit.jupiter.api.Test;

class PaymentWebhookEventTest {
    private static final Instant NOW = Instant.parse("2026-12-30T10:00:00Z");

    @Test
    void startsReceivedAndCanBeProcessedOnce() {
        PaymentWebhookEvent event = new PaymentWebhookEvent("evt_1", "payment.captured", "{}", NOW);

        assertEquals(WebhookProcessingStatus.RECEIVED, event.getProcessingStatus());
        assertEquals(0, event.getProcessingAttempts());

        event.markProcessing(NOW);
        assertEquals(WebhookProcessingStatus.PROCESSING, event.getProcessingStatus());
        assertEquals(1, event.getProcessingAttempts());

        event.markProcessed(NOW.plusSeconds(1));
        assertEquals(WebhookProcessingStatus.PROCESSED, event.getProcessingStatus());
        assertEquals(NOW.plusSeconds(1), event.getProcessedAt());
        assertEquals(null, event.getLastProcessingError());
    }

    @Test
    void retryableFailureCanBeRetriedAndThenDeadLettered() {
        PaymentWebhookEvent event = new PaymentWebhookEvent("evt_2", "payment.failed", "{}", NOW);
        event.markProcessing(NOW);
        event.markRetryableFailure("temporary provider lookup failure", NOW.plusSeconds(30));

        assertEquals(WebhookProcessingStatus.RETRYABLE_FAILURE, event.getProcessingStatus());
        assertEquals(NOW.plusSeconds(30), event.getNextAttemptAt());

        event.markProcessing(NOW.plusSeconds(30));
        assertEquals(2, event.getProcessingAttempts());
        event.markDeadLetter("retry limit reached");

        assertEquals(WebhookProcessingStatus.DEAD_LETTER, event.getProcessingStatus());
        assertEquals("retry limit reached", event.getLastProcessingError());
    }

    @Test
    void rejectsInvalidStateTransitions() {
        PaymentWebhookEvent event = new PaymentWebhookEvent("evt_3", "payment.captured", "{}", NOW);

        assertThrows(IllegalStateException.class, () -> event.markProcessed(NOW));
        event.markProcessing(NOW);
        event.markProcessed(NOW.plusSeconds(1));
        assertThrows(IllegalStateException.class, () -> event.markProcessing(NOW.plusSeconds(2)));
    }
}
