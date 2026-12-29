package com.karvio.order.catalogue;

import java.math.BigDecimal;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.HttpStatusCodeException;

@Component
public class ProductCatalogueClient {
    private final RestClient restClient;

    public ProductCatalogueClient(
            RestClient.Builder builder,
            @Value("${karvio.services.product.base-url:http://localhost:8081}") String baseUrl) {
        this.restClient = builder.baseUrl(baseUrl).build();
    }

    public CatalogueProduct getApprovedProduct(String productId) {
        try {
            CatalogueProduct product = restClient.get()
                    .uri("/api/v1/products/{productId}", productId)
                    .retrieve()
                    .body(CatalogueProduct.class);
            if (product == null || product.id() == null || product.name() == null
                    || product.price() == null || product.price().signum() <= 0
                    || !product.active() || !"approved".equalsIgnoreCase(product.approvalStatus())) {
                throw new ProductUnavailableException(productId);
            }
            return product;
        } catch (HttpStatusCodeException exception) {
            if (exception.getStatusCode().value() == 404) {
                throw new ProductUnavailableException(productId);
            }
            throw new CatalogueUnavailableException(exception);
        } catch (RestClientException exception) {
            throw new CatalogueUnavailableException(exception);
        }
    }

    public record CatalogueProduct(
            String id,
            String name,
            String slug,
            String brand,
            String category,
            BigDecimal price,
            boolean active,
            String approvalStatus) { }
}
