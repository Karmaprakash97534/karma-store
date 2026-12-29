package com.karvio.product.catalogue;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Validated
@RestController
@RequestMapping("/api/v1/products")
public class ProductController {
    private final ProductCatalogueService catalogue;

    public ProductController(ProductCatalogueService catalogue) {
        this.catalogue = catalogue;
    }

    @GetMapping
    public List<ProductDocument> list(
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "24") @Min(1) @Max(100) int size) {
        return catalogue.findPublicProducts(page, size);
    }

    @GetMapping("/{productId}")
    public ProductPurchaseView getPurchasableProduct(@PathVariable @NotBlank @Size(max = 100) String productId) {
        return catalogue.findPurchasableProduct(productId);
    }

    @GetMapping("/suggestions")
    public List<String> suggestions(
            @RequestParam @NotBlank @Size(max = 80) String prefix,
            @RequestParam(defaultValue = "8") @Min(1) @Max(10) int limit) {
        return catalogue.suggest(prefix, limit);
    }
}
