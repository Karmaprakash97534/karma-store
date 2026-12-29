package com.karvio.paymentservice.domain;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;

class PaymentTest {
    @Test
    void createsInrPaymentUsingIntegerPaise() {
        Payment payment = new Payment("order-1", "customer-1", 129900, "INR", "checkout-1");
        assertEquals(129900L, payment.getAmountPaise());
        assertEquals(PaymentStatus.CREATED, payment.getStatus());
        assertEquals("INR", payment.getCurrency());
    }

    @Test
    void rejectsInvalidMoneyAndCurrency() {
        assertThrows(IllegalArgumentException.class,
            () -> new Payment("order-1", "customer-1", 0, "INR", "key-1"));
        assertThrows(IllegalArgumentException.class,
            () -> new Payment("order-1", "customer-1", 100, "USD", "key-1"));
    }

    @Test
    void allowsCaptureAfterAuthorization() {
        Payment payment = new Payment("order-1", "customer-1", 10000, "INR", "key-1");
        payment.transitionTo(PaymentStatus.AUTHORIZED);
        payment.transitionTo(PaymentStatus.CAPTURED);
        assertEquals(PaymentStatus.CAPTURED, payment.getStatus());
    }

    @Test
    void rejectsImpossibleStateTransition() {
        Payment payment = new Payment("order-1", "customer-1", 10000, "INR", "key-1");
        assertThrows(IllegalStateException.class,
            () -> payment.transitionTo(PaymentStatus.REFUNDED));
        assertEquals(PaymentStatus.CREATED, payment.getStatus());
    }

    @Test
    void preventsReplacingProviderReferences() {
        Payment payment = new Payment("order-1", "customer-1", 10000, "INR", "key-1");
        payment.attachProviderOrder("rzp_order_1");
        assertThrows(IllegalStateException.class,
            () -> payment.attachProviderOrder("rzp_order_2"));
    }
}
