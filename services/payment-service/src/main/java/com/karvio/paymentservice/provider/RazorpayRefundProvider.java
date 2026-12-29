package com.karvio.paymentservice.provider;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.Objects;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Razorpay refund adapter. This component is intentionally not scheduled or
 * exposed through a controller; callers must persist the refund intent first.
 */
@Component
@ConditionalOnProperty(prefix = "karvio.payment.razorpay.refunds", name = "enabled", havingValue = "true")
public class RazorpayRefundProvider implements RefundProvider {
    private final RestClient restClient;

    public RazorpayRefundProvider(
            RestClient.Builder builder,
            @Value("${karvio.payment.razorpay.base-url:https://api.razorpay.com}") String baseUrl,
            @Value("${karvio.payment.razorpay.key-id:}") String keyId,
            @Value("${karvio.payment.razorpay.key-secret:}") String keySecret) {
        if (keyId == null || keyId.isBlank() || keySecret == null || keySecret.isBlank()) {
            throw new IllegalArgumentException("Razorpay API credentials must be configured before refund adapter use");
        }
        this.restClient = builder.clone()
                .baseUrl(Objects.requireNonNull(baseUrl, "baseUrl"))
                .defaultHeaders(headers -> headers.setBasicAuth(keyId, keySecret))
                .build();
    }

    @Override
    public RefundProviderResult createOrGetRefund(RefundProviderRequest request) {
        Objects.requireNonNull(request, "request");
        RazorpayRefundResponse response;
        try {
            response = restClient.post()
                    .uri("/v1/payments/{paymentId}/refund", request.providerPaymentId())
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("X-Refund-Idempotency", request.idempotencyKey())
                    .body(new CreateRefundBody(request.amountPaise(), request.currency()))
                    .retrieve()
                    .body(RazorpayRefundResponse.class);
        } catch (RestClientException exception) {
            throw new RefundProviderException("Razorpay refund request failed; reconcile before retrying", exception);
        }
        validateResponse(response, request);
        return response.toResult();
    }

    @Override
    public RefundProviderResult fetchRefund(String providerRefundId) {
        if (providerRefundId == null || providerRefundId.isBlank()) {
            throw new IllegalArgumentException("providerRefundId is required");
        }
        RazorpayRefundResponse response;
        try {
            response = restClient.get()
                    .uri("/v1/refunds/{refundId}", providerRefundId)
                    .retrieve()
                    .body(RazorpayRefundResponse.class);
        } catch (RestClientException exception) {
            throw new RefundProviderException("Razorpay refund lookup failed", exception);
        }
        if (response == null) {
            throw new RefundProviderException("Razorpay returned an empty refund response");
        }
        if (!providerRefundId.equals(response.id())) {
            throw new RefundProviderException("Razorpay refund lookup returned a different refund ID");
        }
        return response.toResult();
    }

    private static void validateResponse(RazorpayRefundResponse response, RefundProviderRequest request) {
        if (response == null || response.id() == null || response.id().isBlank()
                || !request.providerPaymentId().equals(response.paymentId())
                || response.amount() == null || response.amount() != request.amountPaise()
                || !request.currency().equals(response.currency())) {
            throw new RefundProviderException("Razorpay refund response does not match the persisted refund command");
        }
        response.toResult();
    }

    private record CreateRefundBody(long amount, String currency) {}

    private record RazorpayRefundResponse(
            String id,
            @JsonProperty("payment_id") String paymentId,
            Long amount,
            String currency,
            String status) {
        RefundProviderResult toResult() {
            RefundProviderStatus normalized = switch (status == null ? "" : status.toLowerCase()) {
                case "pending" -> RefundProviderStatus.PENDING;
                case "processed" -> RefundProviderStatus.PROCESSED;
                case "failed" -> RefundProviderStatus.FAILED;
                default -> throw new RefundProviderException("Unsupported Razorpay refund status");
            };
            return new RefundProviderResult(id, normalized);
        }
    }
}
