package com.karvio.product.catalogue;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Validated
@RestController
@RequestMapping("/api/v1/products")
public class ProductController {
    private final ProductCatalogueService catalogue;
    private final String expectedServiceToken;

    public ProductController(ProductCatalogueService catalogue,
            @Value("${karvio.security.product-service-token:}") String expectedServiceToken) {
        this.catalogue = catalogue;
        this.expectedServiceToken = expectedServiceToken == null ? "" : expectedServiceToken;
    }

    @GetMapping
    public List<ProductDocument> list(
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "24") @Min(1) @Max(100) int size) {
        return catalogue.findPublicProducts(page, size);
    }

    @GetMapping("/{productId}")
    public ProductPurchaseView getPurchasableProduct(
            @PathVariable @NotBlank @Size(max = 100) String productId,
            @RequestHeader(name = "X-Karvio-Service-Token", required = false) String suppliedToken) {
        if (!hasValidServiceToken(suppliedToken)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Valid service credentials are required");
        }
        return catalogue.findPurchasableProduct(productId);
    }

    private boolean hasValidServiceToken(String suppliedToken) {
        if (expectedServiceToken.isBlank() || suppliedToken == null || suppliedToken.isBlank()) {
            return false;
        }
        return MessageDigest.isEqual(
                expectedServiceToken.getBytes(StandardCharsets.UTF_8),
                suppliedToken.getBytes(StandardCharsets.UTF_8));
    }

    @GetMapping("/suggestions")
    public List<String> suggestions(
            @RequestParam @NotBlank @Size(max = 80) String prefix,
            @RequestParam(defaultValue = "8") @Min(1) @Max(10) int limit) {
        return catalogue.suggest(prefix, limit);
    }
}
