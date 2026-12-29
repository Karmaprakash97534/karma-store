package com.karvio.paymentservice.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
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
}
