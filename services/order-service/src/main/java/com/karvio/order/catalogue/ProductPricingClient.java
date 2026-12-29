package com.karvio.order.catalogue;

import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.client.loadbalancer.LoadBalanced;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import com.karvio.order.service.ProductCatalogueUnavailableException;
import com.karvio.order.service.ProductNotAvailableException;

@Component
public class ProductPricingClient {
    private final RestClient client;

    public ProductPricingClient(@LoadBalanced RestClient.Builder builder,
            @Value("${karvio.services.product-base-url:http://localhost:8081}") String baseUrl,
            @Value("${karvio.services.product-service-token:}") String serviceToken,
            @Value("${karvio.services.product-connect-timeout:2s}") Duration connectTimeout,
            @Value("${karvio.services.product-read-timeout:3s}") Duration readTimeout) {
        if (serviceToken == null || serviceToken.isBlank()) {
            throw new IllegalStateException("PRODUCT_SERVICE_TOKEN must be configured for Order Service");
        }
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(connectTimeout);
        requestFactory.setReadTimeout(readTimeout);
        this.client = builder.clone()
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .defaultHeader("X-Karvio-Service-Token", serviceToken)
                .build();
    }

    public ProductPrice getPurchasableProduct(String productId) {
        try {
            ProductPrice product = client.get()
                    .uri("/api/v1/products/{productId}", productId)
                    .retrieve()
                    .body(ProductPrice.class);
            if (product == null || product.id() == null || product.name() == null || product.price() == null) {
                throw new ProductCatalogueUnavailableException("Product catalogue returned an incomplete product");
            }
            return product;
        } catch (HttpClientErrorException.NotFound exception) {
            throw new ProductNotAvailableException(productId);
        } catch (RestClientException exception) {
            throw new ProductCatalogueUnavailableException("Product catalogue is temporarily unavailable", exception);
        }
    }

    public record ProductPrice(String id, String name, java.math.BigDecimal price) { }
}
