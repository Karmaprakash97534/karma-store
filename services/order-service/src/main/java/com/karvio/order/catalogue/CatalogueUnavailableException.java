package com.karvio.order.catalogue;

public class CatalogueUnavailableException extends RuntimeException {
    public CatalogueUnavailableException(Throwable cause) {
        super("Product catalogue is temporarily unavailable", cause);
    }
}
