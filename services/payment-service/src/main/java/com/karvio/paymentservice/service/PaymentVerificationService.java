package com.karvio.paymentservice.service;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import com.karvio.paymentservice.domain.Payment;
import com.karvio.paymentservice.domain.PaymentStatus;
import com.karvio.paymentservice.repository.PaymentRepository;
import com.karvio.paymentservice.security.RazorpaySignatureVerifier;

@Service
public class PaymentVerificationService {
    private final PaymentRepository repository;
    private final String keySecret;

    public PaymentVerificationService(PaymentRepository repository,
            @org.springframework.beans.factory.annotation.Value("${karvio.payment.razorpay.key-secret:}") String keySecret) {
        this.repository = repository;
        this.keySecret = keySecret;
    }

    public VerificationResult verify(String paymentRecordId, String customerId,
                                     String providerPaymentId, String suppliedSignature) {
        Payment payment = repository.findByIdAndCustomerId(paymentRecordId, customerId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Payment not found"));
        if (payment.getProviderOrderId() == null || payment.getProviderOrderId().isBlank()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Provider order has not been created");
        }
        if (providerPaymentId == null || providerPaymentId.isBlank()
                || suppliedSignature == null || suppliedSignature.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Payment callback fields are required");
        }
        if (!RazorpaySignatureVerifier.verify(
                payment.getProviderOrderId() + "|" + providerPaymentId, suppliedSignature, keySecret)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid payment signature");
        }

        if (payment.getProviderPaymentId() != null) {
            if (!payment.getProviderPaymentId().equals(providerPaymentId)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "A different provider payment is already attached");
            }
            return new VerificationResult(payment.getId(), payment.getStatus().name(), true);
        }
        if (payment.getStatus() != PaymentStatus.CREATED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Payment is not awaiting checkout verification");
        }
        payment.attachProviderPayment(providerPaymentId);
        payment.transitionTo(PaymentStatus.AUTHORIZED);
        repository.save(payment);
        return new VerificationResult(payment.getId(), payment.getStatus().name(), false);
    }

    public record VerificationResult(String paymentId, String status, boolean duplicate) {}
}
