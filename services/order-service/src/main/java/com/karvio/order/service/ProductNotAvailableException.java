package com.karvio.order.service;

public class ProductNotAvailableException extends RuntimeException {
    public ProductNotAvailableException(String productId) {
        super("Product is not available for purchase: " + productId);
    }
}
