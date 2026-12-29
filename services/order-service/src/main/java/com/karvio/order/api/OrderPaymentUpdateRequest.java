package com.karvio.order.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;

public record OrderPaymentUpdateRequest(
        @NotBlank String providerPaymentId,
        @Positive long amountPaise,
        @NotBlank @Pattern(regexp = "INR") String currency,
        @NotBlank @Pattern(regexp = "CAPTURED|FAILED") String status) {
}
