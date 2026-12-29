package com.karvio.order.service;

public class ProductCatalogueUnavailableException extends RuntimeException {
    public ProductCatalogueUnavailableException(String message) { super(message); }
    public ProductCatalogueUnavailableException(String message, Throwable cause) { super(message, cause); }
}
