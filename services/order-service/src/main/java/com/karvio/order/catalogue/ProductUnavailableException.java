package com.karvio.order.catalogue;

public class ProductUnavailableException extends RuntimeException {
    public ProductUnavailableException(String productId) {
        super("Product is not available for ordering: " + productId);
    }
}
