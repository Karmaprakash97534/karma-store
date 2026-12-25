package com.karvio.catalog;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.List;

@RestController
@RequestMapping("/api/v1/catalog")
public class CatalogController {

    private final List<ProductSummary> demoProducts = List.of(
            new ProductSummary("demo-shirt", "KARVIO Classic Shirt", "Fashion", new BigDecimal("899.00"), true),
            new ProductSummary("demo-headphones", "KARVIO Wireless Headphones", "Electronics", new BigDecimal("1499.00"), true),
            new ProductSummary("demo-bottle", "KARVIO Steel Bottle", "Home & Kitchen", new BigDecimal("499.00"), false)
    );

    @GetMapping("/health")
    public HealthResponse health() {
        return new HealthResponse("ok", "karvio-catalog-java");
    }

    @GetMapping("/products")
    public List<ProductSummary> products(@RequestParam(required = false) String category) {
        if (category == null || category.isBlank()) return demoProducts;
        return demoProducts.stream()
                .filter(product -> product.category().equalsIgnoreCase(category.trim()))
                .toList();
    }

    @PostMapping("/validate")
    public ProductValidation validate(@RequestBody ProductInput input) {
        if (input.title() == null || input.title().isBlank()
                || input.category() == null || input.category().isBlank()
                || input.price() == null || input.price().compareTo(BigDecimal.ZERO) < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Valid title, category and non-negative price are required");
        }
        return new ProductValidation(true, "Product data is valid");
    }

    public record HealthResponse(String status, String service) {}
    public record ProductValidation(boolean valid, String message) {}
    public record ProductInput(
            @NotBlank String title,
            @NotBlank String category,
            @NotNull @DecimalMin("0.00") BigDecimal price
    ) {}
}
