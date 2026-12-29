package com.karvio.paymentservice.service;

import static org.mockito.Mockito.*;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.karvio.paymentservice.domain.Payment;
import com.karvio.paymentservice.domain.PaymentStatus;
import com.karvio.paymentservice.domain.PaymentWebhookEvent;
import com.karvio.paymentservice.repository.PaymentRepository;

class RazorpayWebhookProcessorTest {
    private PaymentWebhookService webhookService;
    private PaymentRepository paymentRepository;
    private RazorpayWebhookProcessor processor;

    @BeforeEach
    void setUp() {
        webhookService = mock(PaymentWebhookService.class);
        paymentRepository = mock(PaymentRepository.class);
        processor = new RazorpayWebhookProcessor(webhookService, paymentRepository, new ObjectMapper());
    }

    @Test
    void capturedEventValidatesAndCapturesPayment() {
        Payment payment = new Payment("order-1", "customer-1", 12500, "INR", "idem-1");
        payment.attachProviderOrder("order_provider_1");
        when(paymentRepository.findByProviderOrderId("order_provider_1")).thenReturn(Optional.of(payment));
        PaymentWebhookEvent event = event("payment.captured");

        processor.processClaimed(event);

        org.junit.jupiter.api.Assertions.assertEquals(PaymentStatus.CAPTURED, payment.getStatus());
        verify(paymentRepository).save(payment);
        verify(webhookService).markProcessed("evt-1", "claim-1");
    }

    @Test
    void lateFailureDoesNotDowngradeCapturedPayment() {
        Payment payment = new Payment("order-1", "customer-1", 12500, "INR", "idem-1");
        payment.attachProviderOrder("order_provider_1");
        payment.attachProviderPayment("pay_1");
        payment.transitionTo(PaymentStatus.CAPTURED);
        when(paymentRepository.findByProviderOrderId("order_provider_1")).thenReturn(Optional.of(payment));
        PaymentWebhookEvent event = event("payment.failed");

        processor.processClaimed(event);

        org.junit.jupiter.api.Assertions.assertEquals(PaymentStatus.CAPTURED, payment.getStatus());
        verify(paymentRepository, never()).save(any());
        verify(webhookService).markProcessed("evt-1", "claim-1");
    }

    @Test
    void amountMismatchIsDeadLettered() {
        Payment payment = new Payment("order-1", "customer-1", 12500, "INR", "idem-1");
        payment.attachProviderOrder("order_provider_1");
        when(paymentRepository.findByProviderOrderId("order_provider_1")).thenReturn(Optional.of(payment));
        PaymentWebhookEvent event = new PaymentWebhookEvent("evt-1", "payment.captured",
                payload(12501), Instant.now());
        ReflectionTestUtils.setField(event, "claimToken", "claim-1");
        ReflectionTestUtils.setField(event, "processingAttempts", 1);
        ReflectionTestUtils.setField(event, "processingStatus",
                com.karvio.paymentservice.domain.WebhookProcessingStatus.PROCESSING);

        processor.processClaimed(event);

        verify(paymentRepository, never()).save(any());
        verify(webhookService).markDeadLetter(eq("evt-1"), eq("claim-1"), contains("amount"));
        verify(webhookService, never()).markProcessed(anyString(), anyString());
    }

    private static PaymentWebhookEvent event(String type) {
        PaymentWebhookEvent event = new PaymentWebhookEvent("evt-1", type, payload(12500), Instant.now());
        ReflectionTestUtils.setField(event, "claimToken", "claim-1");
        ReflectionTestUtils.setField(event, "processingAttempts", 1);
        ReflectionTestUtils.setField(event, "processingStatus",
                com.karvio.paymentservice.domain.WebhookProcessingStatus.PROCESSING);
        return event;
    }

    private static String payload(long amount) {
        return """
                {"payload":{"payment":{"entity":{
                  "id":"pay_1","order_id":"order_provider_1","amount":%d,"currency":"INR"
                }}}}
                """.formatted(amount);
    }
}
