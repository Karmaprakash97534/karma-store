package com.karvio.paymentservice.order;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class OrderPaymentContextClient {
    private final RestClient restClient;

    public OrderPaymentContextClient(
            RestClient.Builder builder,
            @Value("${karvio.services.order-base-url}") String orderBaseUrl) {
        this.restClient = builder.baseUrl(orderBaseUrl).build();
    }

    public OrderSnapshot getOwnedOrder(String orderId, String bearerToken) {
        return restClient.get()
                .uri("/api/v1/orders/{orderId}", orderId)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + bearerToken)
                .retrieve()
                .body(OrderSnapshot.class);
    }
}
