package com.karvio.paymentservice.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import java.math.BigDecimal;
import java.lang.reflect.Field;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import com.karvio.paymentservice.domain.Payment;
import com.karvio.paymentservice.order.OrderPaymentContextClient;
import com.karvio.paymentservice.order.OrderSnapshot;
import com.karvio.paymentservice.provider.RazorpayOrderClient;
import com.karvio.paymentservice.repository.PaymentRepository;

class PaymentCreationServiceTest {
    @Test
    void createsProviderOrderUsingTrustedOrderAmountAndStableReceipt() {
        PaymentRepository repository = mock(PaymentRepository.class);
        OrderPaymentContextClient orderClient = mock(OrderPaymentContextClient.class);
        RazorpayOrderClient razorpay = mock(RazorpayOrderClient.class);
        when(orderClient.getOwnedOrder("order-1", "jwt"))
                .thenReturn(new OrderSnapshot("order-1", "customer-1", new BigDecimal("1299.50"), "PLACED"));
        when(repository.findByOrderIdAndIdempotencyKey("order-1", "attempt-1"))
                .thenReturn(Optional.empty());
        when(repository.save(any(Payment.class))).thenAnswer(invocation -> {
            Payment p = invocation.getArgument(0);
            setId(p, "paymentmongoid123456789012");
            return p;
        });
        when(repository.claimProviderOrderCreation("paymentmongoid123456789012")).thenReturn(true);
        when(razorpay.createOrder(129950L, "paymentmongoid123456789012"))
                .thenReturn(new RazorpayOrderClient.RazorpayOrder("order_rzp123", 129950L, "INR"));
        when(razorpay.getKeyId()).thenReturn("rzp_test_public");

        PaymentCreationService service = new PaymentCreationService(repository, orderClient, razorpay);
        var checkout = service.create("order-1", "customer-1", "jwt", "attempt-1");

        assertEquals("order_rzp123", checkout.razorpayOrderId());
        assertEquals(129950L, checkout.amountPaise());
        assertEquals("rzp_test_public", checkout.razorpayKeyId());
        verify(razorpay).createOrder(129950L, "paymentmongoid123456789012");
        verify(repository, times(2)).save(any(Payment.class));
    }

    @Test
    void refusesOrderOwnedByAnotherCustomer() {
        PaymentRepository repository = mock(PaymentRepository.class);
        OrderPaymentContextClient orderClient = mock(OrderPaymentContextClient.class);
        RazorpayOrderClient razorpay = mock(RazorpayOrderClient.class);
        when(orderClient.getOwnedOrder("order-1", "jwt"))
                .thenReturn(new OrderSnapshot("order-1", "someone-else", new BigDecimal("100.00"), "PLACED"));

        PaymentCreationService service = new PaymentCreationService(repository, orderClient, razorpay);
        assertThrows(ResponseStatusException.class,
                () -> service.create("order-1", "customer-1", "jwt", "attempt-1"));
        verifyNoInteractions(repository, razorpay);
    }

    @Test
    void refusesOrderWithUnsupportedPrecision() {
        PaymentRepository repository = mock(PaymentRepository.class);
        OrderPaymentContextClient orderClient = mock(OrderPaymentContextClient.class);
        RazorpayOrderClient razorpay = mock(RazorpayOrderClient.class);
        when(orderClient.getOwnedOrder("order-1", "jwt"))
                .thenReturn(new OrderSnapshot("order-1", "customer-1", new BigDecimal("100.001"), "PLACED"));

        PaymentCreationService service = new PaymentCreationService(repository, orderClient, razorpay);
        assertThrows(ResponseStatusException.class,
                () -> service.create("order-1", "customer-1", "jwt", "attempt-1"));
        verifyNoInteractions(repository, razorpay);
    }

    private static void setId(Payment payment, String id) {
        try {
            Field field = Payment.class.getDeclaredField("id");
            field.setAccessible(true);
            field.set(payment, id);
        } catch (ReflectiveOperationException exception) {
            throw new AssertionError(exception);
        }
    }
}
