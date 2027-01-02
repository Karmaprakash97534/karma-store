package com.karvio.paymentservice.web;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.ResponseStatus;
import com.karvio.paymentservice.service.PaymentVerificationService;

@RestController
@RequestMapping("/api/v1/payments")
public class PaymentVerificationController {
    private final PaymentVerificationService verificationService;

    public PaymentVerificationController(PaymentVerificationService verificationService) {
        this.verificationService = verificationService;
    }

    @PostMapping("/{paymentId}/verify")
    @ResponseStatus(HttpStatus.OK)
    public PaymentVerificationService.VerificationResult verify(
            @PathVariable String paymentId,
            @Valid @RequestBody VerifyPaymentRequest request,
            @AuthenticationPrincipal Jwt jwt) {
        return verificationService.verify(paymentId, jwt.getSubject(),
                request.razorpayPaymentId(), request.razorpaySignature());
    }

    public record VerifyPaymentRequest(@NotBlank String razorpayPaymentId,
                                       @NotBlank String razorpaySignature) {}
}
