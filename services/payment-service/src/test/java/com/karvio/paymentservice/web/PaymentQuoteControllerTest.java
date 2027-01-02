package com.karvio.paymentservice.web;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import com.karvio.paymentservice.order.OrderPaymentContextClient;
import com.karvio.paymentservice.order.OrderSnapshot;

class PaymentQuoteControllerTest {
    @Test
    void returnsServerCalculatedOrderTotalAsIntegerPaise() {
        OrderPaymentContextClient client = mock(OrderPaymentContextClient.class);
        when(client.getOwnedOrder("order-42", "signed-jwt"))
                .thenReturn(new OrderSnapshot("order-42", "customer-7", new BigDecimal("1299.50"), "PLACED"));
        PaymentQuoteController controller = new PaymentQuoteController(client);
        Jwt jwt = Jwt.withTokenValue("signed-jwt").header("alg", "HS256")
                .claim("sub", "customer-7").build();

        var quote = controller.quote("order-42", jwt);

        assertEquals("order-42", quote.orderId());
        assertEquals(129950L, quote.amountPaise());
        assertEquals("INR", quote.currency());
        verify(client).getOwnedOrder("order-42", "signed-jwt");
    }

    @Test
    void rejectsAmountsWithMoreThanTwoDecimalPlaces() {
        OrderPaymentContextClient client = mock(OrderPaymentContextClient.class);
        when(client.getOwnedOrder("order-42", "signed-jwt"))
                .thenReturn(new OrderSnapshot("order-42", "customer-7", new BigDecimal("10.001"), "PLACED"));
        PaymentQuoteController controller = new PaymentQuoteController(client);
        Jwt jwt = Jwt.withTokenValue("signed-jwt").header("alg", "HS256")
                .claim("sub", "customer-7").build();

        assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> controller.quote("order-42", jwt));
    }
}
