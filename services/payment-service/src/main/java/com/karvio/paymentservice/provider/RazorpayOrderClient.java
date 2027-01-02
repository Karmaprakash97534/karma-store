package com.karvio.paymentservice.provider;

import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/** Server-side Razorpay Orders API adapter. Never expose the key secret to the browser. */
@Component
public class RazorpayOrderClient {
    private final RestClient restClient;
    private final String keyId;

    public RazorpayOrderClient(
            RestClient.Builder builder,
            @Value("${karvio.payment.razorpay.key-id:}") String keyId,
            @Value("${karvio.payment.razorpay.key-secret:}") String keySecret) {
        this.keyId = keyId;
        if (keyId == null || keyId.isBlank() || keySecret == null || keySecret.isBlank()) {
            this.restClient = null;
        } else {
            this.restClient = builder
                    .baseUrl("https://api.razorpay.com")
                    .defaultHeaders(headers -> headers.setBasicAuth(keyId, keySecret))
                    .build();
        }
    }

    public RazorpayOrder createOrder(long amountPaise, String receipt) {
        if (restClient == null) {
            throw new IllegalStateException("Razorpay credentials are not configured");
        }
        Map<?, ?> response = restClient.post()
                .uri("/v1/orders")
                .header(HttpHeaders.CONTENT_TYPE, "application/json")
                .body(Map.of("amount", amountPaise, "currency", "INR", "receipt", receipt))
                .retrieve()
                .body(Map.class);
        if (response == null || !(response.get("id") instanceof String id) || id.isBlank()
                || !(response.get("amount") instanceof Number amount)
                || amount.longValue() != amountPaise
                || !"INR".equals(response.get("currency"))) {
            throw new IllegalStateException("Razorpay returned an invalid order response");
        }
        return new RazorpayOrder(id, amountPaise, "INR");
    }

    public String getKeyId() {
        if (keyId == null || keyId.isBlank()) {
            throw new IllegalStateException("Razorpay key ID is not configured");
        }
        return keyId;
    }

    public record RazorpayOrder(String id, long amount, String currency) {}
}
