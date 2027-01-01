package com.karvio.paymentservice.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.lang.reflect.Field;
import java.util.Optional;
import java.util.Set;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import com.karvio.paymentservice.domain.Payment;
import com.karvio.paymentservice.domain.PaymentStatus;
import com.karvio.paymentservice.repository.PaymentRepository;

class PaymentVerificationServiceTest {
    private static final String SECRET = "test-secret-with-at-least-32-bytes";

    @Test
    void verifiesSignatureUsingStoredProviderOrderAndUsesAtomicAuthorizedTransition() throws Exception {
        PaymentRepository repository = mock(PaymentRepository.class);
        Payment payment = payment();
        when(repository.findByIdAndCustomerId("payment-1", "customer-1")).thenReturn(Optional.of(payment));
        when(repository.transitionFromStatuses("order_rzp_123", Set.of(PaymentStatus.CREATED),
                PaymentStatus.AUTHORIZED, "pay_123")).thenReturn(true);
        String signature = sign("order_rzp_123|pay_123");

        PaymentVerificationService service = new PaymentVerificationService(repository, SECRET);
        var result = service.verify("payment-1", "customer-1", "pay_123", signature);

        assertEquals("AUTHORIZED", result.status());
        assertFalse(result.duplicate());
        verify(repository).transitionFromStatuses("order_rzp_123", Set.of(PaymentStatus.CREATED),
                PaymentStatus.AUTHORIZED, "pay_123");
        verify(repository, never()).save(any());
    }

    @Test
    void preservesCapturedStateWhenWebhookWinsRaceAgainstStaleCheckoutVerification() throws Exception {
        PaymentRepository repository = mock(PaymentRepository.class);
        Payment staleCheckoutSnapshot = payment();
        Payment capturedByWebhook = payment();
        capturedByWebhook.attachProviderPayment("pay_123");
        capturedByWebhook.transitionTo(PaymentStatus.AUTHORIZED);
        capturedByWebhook.transitionTo(PaymentStatus.CAPTURED);

        when(repository.findByIdAndCustomerId("payment-1", "customer-1"))
                .thenReturn(Optional.of(staleCheckoutSnapshot), Optional.of(capturedByWebhook));
        when(repository.transitionFromStatuses("order_rzp_123", Set.of(PaymentStatus.CREATED),
                PaymentStatus.AUTHORIZED, "pay_123")).thenReturn(false);

        PaymentVerificationService service = new PaymentVerificationService(repository, SECRET);
        var result = service.verify("payment-1", "customer-1", "pay_123",
                sign("order_rzp_123|pay_123"));

        assertEquals("CAPTURED", result.status());
        assertTrue(result.duplicate());
        assertEquals(PaymentStatus.CAPTURED, capturedByWebhook.getStatus());
        verify(repository, never()).save(any());
    }

    @Test
    void rejectsInvalidSignatureWithoutChangingPayment() {
        PaymentRepository repository = mock(PaymentRepository.class);
        Payment payment = payment();
        when(repository.findByIdAndCustomerId("payment-1", "customer-1")).thenReturn(Optional.of(payment));

        PaymentVerificationService service = new PaymentVerificationService(repository, SECRET);
        assertThrows(ResponseStatusException.class,
                () -> service.verify("payment-1", "customer-1", "pay_123", "00"));
        assertEquals(PaymentStatus.CREATED, payment.getStatus());
        assertNull(payment.getProviderPaymentId());
        verify(repository, never()).transitionFromStatuses(anyString(), anySet(), any(), anyString());
        verify(repository, never()).save(any());
    }

    @Test
    void sameVerifiedCallbackIsIdempotent() throws Exception {
        PaymentRepository repository = mock(PaymentRepository.class);
        Payment payment = payment();
        payment.attachProviderPayment("pay_123");
        payment.transitionTo(PaymentStatus.AUTHORIZED);
        when(repository.findByIdAndCustomerId("payment-1", "customer-1")).thenReturn(Optional.of(payment));

        PaymentVerificationService service = new PaymentVerificationService(repository, SECRET);
        var result = service.verify("payment-1", "customer-1", "pay_123", sign("order_rzp_123|pay_123"));

        assertTrue(result.duplicate());
        assertEquals("AUTHORIZED", result.status());
        verify(repository, never()).transitionFromStatuses(anyString(), anySet(), any(), anyString());
        verify(repository, never()).save(any());
    }

    private static Payment payment() {
        Payment payment = new Payment("order-1", "customer-1", 129950L, "INR", "idem-1");
        try {
            Field id = Payment.class.getDeclaredField("id");
            id.setAccessible(true);
            id.set(payment, "payment-1");
        } catch (ReflectiveOperationException e) {
            throw new AssertionError(e);
        }
        payment.attachProviderOrder("order_rzp_123");
        return payment;
    }

    private static String sign(String payload) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
    }
}
