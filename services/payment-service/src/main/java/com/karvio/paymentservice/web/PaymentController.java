package com.karvio.paymentservice.web;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.ResponseStatus;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import com.karvio.paymentservice.service.PaymentCreationService;

@RestController
@RequestMapping("/api/v1/payments")
public class PaymentController {
    private final PaymentCreationService paymentCreationService;

    public PaymentController(PaymentCreationService paymentCreationService) {
        this.paymentCreationService = paymentCreationService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PaymentCreationService.PaymentCheckout create(
            @Valid @RequestBody CreatePaymentRequest request,
            @RequestHeader("Idempotency-Key") String idempotencyKey,
            @AuthenticationPrincipal Jwt jwt) {
        return paymentCreationService.create(request.orderId(), jwt.getSubject(),
                jwt.getTokenValue(), idempotencyKey);
    }

    public record CreatePaymentRequest(@NotBlank String orderId) {}
}
