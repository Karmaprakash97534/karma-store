package com.karvio.product.catalogue;

public class ProductUnavailableException extends RuntimeException {
    public ProductUnavailableException(String productId) {
        super("Product not found: " + productId);
    }
}
