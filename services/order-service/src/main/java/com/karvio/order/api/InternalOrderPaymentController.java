package com.karvio.order.api;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import jakarta.validation.Valid;
import com.karvio.order.model.OrderDocument;
import com.karvio.order.service.OrderService;

/** Private service-to-service callback endpoint; never expose the shared token to browsers. */
@RestController
@RequestMapping("/api/v1/internal/orders")
public class InternalOrderPaymentController {
    private final OrderService orderService;
    private final String expectedServiceToken;

    public InternalOrderPaymentController(OrderService orderService,
            @Value("${karvio.services.order-payment-service-token:}") String expectedServiceToken) {
        this.orderService = orderService;
        this.expectedServiceToken = expectedServiceToken == null ? "" : expectedServiceToken;
    }

    @PostMapping("/{orderId}/payment-status")
    public OrderDocument synchronizePayment(
            @PathVariable String orderId,
            @RequestHeader(name = "X-Karvio-Service-Token", required = false) String suppliedToken,
            @Valid @RequestBody OrderPaymentUpdateRequest request) {
        if (!hasValidServiceToken(suppliedToken)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Valid payment service credentials are required");
        }
        return orderService.synchronizePayment(orderId, request);
    }

    private boolean hasValidServiceToken(String suppliedToken) {
        if (expectedServiceToken.isBlank() || suppliedToken == null || suppliedToken.isBlank()) return false;
        return MessageDigest.isEqual(
                expectedServiceToken.getBytes(StandardCharsets.UTF_8),
                suppliedToken.getBytes(StandardCharsets.UTF_8));
    }
}
