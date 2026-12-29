package com.karvio.paymentservice.service;

import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import java.time.Instant;
import java.util.Optional;
import java.util.Set;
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
    private OrderPaymentStatusClient orderPaymentStatusClient;
    private RazorpayWebhookProcessor processor;

    @BeforeEach
    void setUp() {
        webhookService = mock(PaymentWebhookService.class);
        paymentRepository = mock(PaymentRepository.class);
        orderPaymentStatusClient = mock(OrderPaymentStatusClient.class);
        processor = new RazorpayWebhookProcessor(webhookService, paymentRepository, new ObjectMapper(), orderPaymentStatusClient);
    }

    @Test
    void capturedEventUsesAtomicTransitionAndMarksProcessed() {
        Payment payment = payment(PaymentStatus.CREATED, null);
        when(paymentRepository.findByProviderOrderId("order_provider_1")).thenReturn(Optional.of(payment));
        when(paymentRepository.transitionFromStatuses(eq("order_provider_1"),
                eq(Set.of(PaymentStatus.CREATED, PaymentStatus.AUTHORIZED, PaymentStatus.FAILED)),
                eq(PaymentStatus.CAPTURED), eq("pay_1"))).thenReturn(true);

        processor.processClaimed(event("payment.captured"));

        verify(paymentRepository).transitionFromStatuses(eq("order_provider_1"),
                eq(Set.of(PaymentStatus.CREATED, PaymentStatus.AUTHORIZED, PaymentStatus.FAILED)),
                eq(PaymentStatus.CAPTURED), eq("pay_1"));
        verify(paymentRepository, never()).save(any());
        verify(orderPaymentStatusClient).synchronize("order-1", 12500, "INR", "pay_1", "CAPTURED");
        verify(webhookService).markProcessed("evt-1", "claim-1");
    }

    @Test
    void lateFailureCannotDowngradeCapturedPayment() {
        Payment payment = payment(PaymentStatus.CAPTURED, "pay_1");
        when(paymentRepository.findByProviderOrderId("order_provider_1")).thenReturn(Optional.of(payment));

        processor.processClaimed(event("payment.failed"));

        verify(paymentRepository).transitionFromStatuses(eq("order_provider_1"),
                eq(Set.of(PaymentStatus.CREATED, PaymentStatus.AUTHORIZED)),
                eq(PaymentStatus.FAILED), eq("pay_1"));
        verify(paymentRepository, never()).save(any());
        verify(orderPaymentStatusClient).synchronize("order-1", 12500, "INR", "pay_1", "CAPTURED");
        verify(webhookService).markProcessed("evt-1", "claim-1");
    }

    @Test
    void amountMismatchIsDeadLetteredBeforeTransition() {
        Payment payment = payment(PaymentStatus.CREATED, null);
        when(paymentRepository.findByProviderOrderId("order_provider_1")).thenReturn(Optional.of(payment));
        PaymentWebhookEvent event = new PaymentWebhookEvent("evt-1", "payment.captured",
                payload(12501), Instant.now());
        claim(event);

        processor.processClaimed(event);

        verify(paymentRepository, never()).transitionFromStatuses(anyString(), anySet(), any(), anyString());
        verify(webhookService).markDeadLetter(eq("evt-1"), eq("claim-1"), contains("amount"));
        verify(webhookService, never()).markProcessed(anyString(), anyString());
    }

    @Test
    void captureCanWinAfterAStaleFailureEvent() {
        Payment payment = payment(PaymentStatus.FAILED, "pay_1");
        when(paymentRepository.findByProviderOrderId("order_provider_1")).thenReturn(Optional.of(payment));
        when(paymentRepository.transitionFromStatuses(eq("order_provider_1"),
                eq(Set.of(PaymentStatus.CREATED, PaymentStatus.AUTHORIZED, PaymentStatus.FAILED)),
                eq(PaymentStatus.CAPTURED), eq("pay_1"))).thenReturn(true);

        processor.processClaimed(event("payment.captured"));

        verify(webhookService).markProcessed("evt-1", "claim-1");
        verify(webhookService, never()).markDeadLetter(anyString(), anyString(), anyString());
    }

    private static Payment payment(PaymentStatus status, String providerPaymentId) {
        Payment payment = new Payment("order-1", "customer-1", 12500, "INR", "idem-1");
        payment.attachProviderOrder("order_provider_1");
        if (providerPaymentId != null) payment.attachProviderPayment(providerPaymentId);
        if (status == PaymentStatus.AUTHORIZED || status == PaymentStatus.CAPTURED || status == PaymentStatus.FAILED) {
            payment.transitionTo(status);
        }
        return payment;
    }

    private static PaymentWebhookEvent event(String type) {
        PaymentWebhookEvent event = new PaymentWebhookEvent("evt-1", type, payload(12500), Instant.now());
        claim(event);
        return event;
    }

    private static void claim(PaymentWebhookEvent event) {
        ReflectionTestUtils.setField(event, "claimToken", "claim-1");
        ReflectionTestUtils.setField(event, "processingAttempts", 1);
        ReflectionTestUtils.setField(event, "processingStatus",
                com.karvio.paymentservice.domain.WebhookProcessingStatus.PROCESSING);
    }

    private static String payload(long amount) {
        return """
                {"payload":{"payment":{"entity":{
                  "id":"pay_1","order_id":"order_provider_1","amount":%d,"currency":"INR"
                }}}}
                """.formatted(amount);
    }

    @Test
    void failedEventSynchronizesFailedStatusToOrderService() {
        Payment payment = payment(PaymentStatus.CREATED, null);
        when(paymentRepository.findByProviderOrderId("order_provider_1")).thenReturn(Optional.of(payment));
        when(paymentRepository.transitionFromStatuses(eq("order_provider_1"),
                eq(Set.of(PaymentStatus.CREATED, PaymentStatus.AUTHORIZED)),
                eq(PaymentStatus.FAILED), eq("pay_1"))).thenReturn(true);

        processor.processClaimed(event("payment.failed"));

        verify(orderPaymentStatusClient).synchronize("order-1", 12500, "INR", "pay_1", "FAILED");
        verify(webhookService).markProcessed("evt-1", "claim-1");
        verify(webhookService, never()).handleFailure(any(), anyString(), any());
    }

    @Test
    void retriesWebhookWhenOrderServiceSynchronizationFails() {
        Payment payment = payment(PaymentStatus.CREATED, null);
        when(paymentRepository.findByProviderOrderId("order_provider_1")).thenReturn(Optional.of(payment));
        when(paymentRepository.transitionFromStatuses(eq("order_provider_1"),
                eq(Set.of(PaymentStatus.CREATED, PaymentStatus.AUTHORIZED, PaymentStatus.FAILED)),
                eq(PaymentStatus.CAPTURED), eq("pay_1"))).thenReturn(true);
        doThrow(new org.springframework.web.client.RestClientException("order service unavailable"))
                .when(orderPaymentStatusClient).synchronize("order-1", 12500, "INR", "pay_1", "CAPTURED");
        PaymentWebhookEvent event = event("payment.captured");

        processor.processClaimed(event);

        verify(webhookService).handleFailure(eq(event), contains("Order Service payment synchronization failed"), any());
        verify(webhookService, never()).markProcessed("evt-1", "claim-1");
    }

}
