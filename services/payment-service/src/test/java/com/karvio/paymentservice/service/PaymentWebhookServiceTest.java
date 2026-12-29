package com.karvio.paymentservice.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import com.karvio.paymentservice.domain.PaymentWebhookEvent;
import com.karvio.paymentservice.repository.PaymentWebhookEventRepository;

@ExtendWith(MockitoExtension.class)
class PaymentWebhookServiceTest {
    @Mock private PaymentWebhookEventRepository repository;
    @InjectMocks private PaymentWebhookService service;

    @Test
    void asksRepositoryForOneAtomicClaimWithBoundedLeaseAndAttempts() {
        Instant now = Instant.parse("2026-12-30T10:00:00Z");
        PaymentWebhookEvent event = new PaymentWebhookEvent("evt_claim", "payment.captured", "{}", now);
        when(repository.claimNextDue(org.mockito.ArgumentMatchers.any(Instant.class),
                org.mockito.ArgumentMatchers.eq(Duration.ofMinutes(2)), org.mockito.ArgumentMatchers.eq(8)))
                .thenReturn(Optional.of(event));

        Optional<PaymentWebhookEvent> claimed = service.claimNextDue();

        assertTrue(claimed.isPresent());
        assertEquals("evt_claim", claimed.get().getEventId());
        verify(repository).claimNextDue(org.mockito.ArgumentMatchers.any(Instant.class),
                org.mockito.ArgumentMatchers.eq(Duration.ofMinutes(2)), org.mockito.ArgumentMatchers.eq(8));
    }

    @Test
    void completionIsFencedByClaimToken() {
        when(repository.markProcessed(org.mockito.ArgumentMatchers.eq("evt_1"),
                org.mockito.ArgumentMatchers.eq("lease-token"), org.mockito.ArgumentMatchers.any(Instant.class)))
                .thenReturn(true);

        assertTrue(service.markProcessed("evt_1", "lease-token"));
        verify(repository).markProcessed(org.mockito.ArgumentMatchers.eq("evt_1"),
                org.mockito.ArgumentMatchers.eq("lease-token"), org.mockito.ArgumentMatchers.any(Instant.class));
    }

    @Test
    void eighthFailedAttemptMovesEventDirectlyToDeadLetter() {
        PaymentWebhookEvent event = new PaymentWebhookEvent("evt_final", "payment.captured", "{}", Instant.now());
        for (int attempt = 0; attempt < 8; attempt++) {
            event.markProcessing(Instant.now());
        }
        // The atomic Mongo claim supplies this token; this test focuses on the
        // service's final-attempt routing decision.
        org.springframework.test.util.ReflectionTestUtils.setField(event, "claimToken", "lease-token");
        when(repository.markDeadLetter("evt_final", "lease-token", "provider unavailable")).thenReturn(true);

        assertTrue(service.handleFailure(event, "provider unavailable", Instant.now().plusSeconds(60)));
        verify(repository).markDeadLetter("evt_final", "lease-token", "provider unavailable");
    }

    @Test
    void earlierFailedAttemptIsScheduledForRetry() {
        PaymentWebhookEvent event = new PaymentWebhookEvent("evt_retry", "payment.captured", "{}", Instant.now());
        event.markProcessing(Instant.now());
        org.springframework.test.util.ReflectionTestUtils.setField(event, "claimToken", "retry-token");
        Instant retryAt = Instant.now().plusSeconds(30);
        when(repository.markRetryableFailure("evt_retry", "retry-token", "temporary error", retryAt))
                .thenReturn(true);

        assertTrue(service.handleFailure(event, "temporary error", retryAt));
        verify(repository).markRetryableFailure("evt_retry", "retry-token", "temporary error", retryAt);
    }

    @Test
    void failureRequiresAnEventAndReason() {
        assertThrows(IllegalArgumentException.class, () -> service.handleFailure(null, "error", Instant.now()));
        PaymentWebhookEvent event = new PaymentWebhookEvent("evt_bad", "payment.failed", "{}", Instant.now());
        assertThrows(IllegalArgumentException.class, () -> service.handleFailure(event, " ", Instant.now()));
    }
}
