package com.karvio.paymentservice.provider;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/**
 * Immutable provider command. The operation ID deterministically derives the
 * Razorpay idempotency key; callers must persist the refund intent before invoking
 * a provider and reuse this exact command (including amount) for every retry.
 */
public record RefundProviderRequest(
        String refundOperationId,
        String providerPaymentId,
        long amountPaise,
        String currency,
        String idempotencyKey) {

    public RefundProviderRequest {
        if (refundOperationId == null || refundOperationId.isBlank()) {
            throw new IllegalArgumentException("refundOperationId is required");
        }
        if (providerPaymentId == null || providerPaymentId.isBlank()) {
            throw new IllegalArgumentException("providerPaymentId is required");
        }
        if (amountPaise <= 0) {
            throw new IllegalArgumentException("amountPaise must be positive");
        }
        if (!"INR".equals(currency)) {
            throw new IllegalArgumentException("Only INR refunds are supported");
        }
        if (idempotencyKey == null || !idempotencyKey.matches("[A-Za-z0-9_-]{10,128}")) {
            throw new IllegalArgumentException("idempotencyKey must be 10-128 URL-safe characters");
        }
        if (!idempotencyKey.equals(idempotencyKeyFor(refundOperationId))) {
            throw new IllegalArgumentException("idempotencyKey must be derived from refundOperationId");
        }
    }

    public static RefundProviderRequest forRefund(
            String refundOperationId, String providerPaymentId, long amountPaise, String currency) {
        return new RefundProviderRequest(refundOperationId, providerPaymentId, amountPaise,
                currency, idempotencyKeyFor(refundOperationId));
    }

    static String idempotencyKeyFor(String refundOperationId) {
        if (refundOperationId == null || refundOperationId.isBlank()) {
            throw new IllegalArgumentException("refundOperationId is required");
        }
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(refundOperationId.getBytes(StandardCharsets.UTF_8));
            return "karvio-refund-" + HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 is unavailable", impossible);
        }
    }
}
