package com.karvio.order.api;

import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import com.karvio.order.catalogue.CatalogueUnavailableException;
import com.karvio.order.catalogue.ProductUnavailableException;
import com.karvio.order.service.IllegalOrderStateException;
import com.karvio.order.service.OrderNotFoundException;

@RestControllerAdvice
public class OrderExceptionHandler {
    @ExceptionHandler(OrderNotFoundException.class)
    public ResponseEntity<Map<String, String>> notFound(OrderNotFoundException exception) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(Map.of("error", "ORDER_NOT_FOUND", "message", exception.getMessage()));
    }

    @ExceptionHandler(ProductUnavailableException.class)
    public ResponseEntity<Map<String, String>> productUnavailable(ProductUnavailableException exception) {
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
                .body(Map.of("error", "PRODUCT_UNAVAILABLE", "message", exception.getMessage()));
    }

    @ExceptionHandler(CatalogueUnavailableException.class)
    public ResponseEntity<Map<String, String>> catalogueUnavailable(CatalogueUnavailableException exception) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("error", "CATALOGUE_UNAVAILABLE", "message", exception.getMessage()));
    }

    @ExceptionHandler(IllegalOrderStateException.class)
    public ResponseEntity<Map<String, String>> invalidTransition(IllegalOrderStateException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(Map.of("error", "INVALID_ORDER_STATE", "message", exception.getMessage()));
    }
}
