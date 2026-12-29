package com.karvio.paymentservice.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import java.time.Duration;

/** Authenticated callback from Payment Service to the Order Service. */
@Component
public class OrderPaymentStatusClient {
    private final RestClient client;
    private final String serviceToken;

    public OrderPaymentStatusClient(RestClient.Builder builder,
            @Value("${karvio.services.order-base-url:http://localhost:8084}") String baseUrl,
            @Value("${karvio.services.order-payment-service-token:}") String serviceToken,
            @Value("${karvio.services.order-connect-timeout:2s}") Duration connectTimeout,
            @Value("${karvio.services.order-read-timeout:3s}") Duration readTimeout) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(connectTimeout);
        factory.setReadTimeout(readTimeout);
        this.client = builder.clone().baseUrl(baseUrl).requestFactory(factory).build();
        this.serviceToken = serviceToken == null ? "" : serviceToken;
    }

    public void synchronize(String orderId, long amountPaise, String currency,
                            String providerPaymentId, String status) {
        if (serviceToken.isBlank()) {
            throw new RestClientException("ORDER_PAYMENT_SERVICE_TOKEN is not configured");
        }
        try {
            client.post()
                    .uri("/api/v1/internal/orders/{orderId}/payment-status", orderId)
                    .header("X-Karvio-Service-Token", serviceToken)
                    .body(new PaymentStatusUpdate(providerPaymentId, amountPaise, currency, status))
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientException exception) {
            throw new RestClientException("Order Service payment synchronization failed", exception);
        }
    }

    private record PaymentStatusUpdate(String providerPaymentId, long amountPaise,
                                       String currency, String status) { }
}
