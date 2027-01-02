package com.karvio.paymentservice.web;

import java.math.BigDecimal;
import java.math.RoundingMode;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import com.karvio.paymentservice.order.OrderPaymentContextClient;
import com.karvio.paymentservice.order.OrderSnapshot;

@RestController
@RequestMapping("/api/v1/payments/orders")
public class PaymentQuoteController {
    private final OrderPaymentContextClient orderClient;

    public PaymentQuoteController(OrderPaymentContextClient orderClient) {
        this.orderClient = orderClient;
    }

    @GetMapping("/{orderId}/quote")
    public PaymentQuoteResponse quote(@PathVariable String orderId, @AuthenticationPrincipal Jwt jwt) {
        OrderSnapshot order = orderClient.getOwnedOrder(orderId, jwt.getTokenValue());
        if (order == null || order.totalAmount() == null || order.totalAmount().signum() <= 0) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Order has no payable total");
        }
        final long amountPaise;
        try {
            amountPaise = order.totalAmount().movePointRight(2)
                    .setScale(0, RoundingMode.UNNECESSARY).longValueExact();
        } catch (ArithmeticException invalidMoney) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Order total is not a valid INR amount");
        }
        return new PaymentQuoteResponse(order.id(), amountPaise, "INR");
    }

    public record PaymentQuoteResponse(String orderId, long amountPaise, String currency) {}
}
