package com.karvio.order.api;

import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import com.karvio.order.service.IllegalOrderStateException;
import com.karvio.order.service.IdempotencyConflictException;
import com.karvio.order.service.OrderNotFoundException;
import com.karvio.order.service.ProductCatalogueUnavailableException;
import com.karvio.order.service.ProductNotAvailableException;

@RestControllerAdvice
public class OrderExceptionHandler {
    @ExceptionHandler(OrderNotFoundException.class)
    public ResponseEntity<Map<String, String>> notFound(OrderNotFoundException exception) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(Map.of("error", "ORDER_NOT_FOUND", "message", exception.getMessage()));
    }

    @ExceptionHandler(ProductNotAvailableException.class)
    public ResponseEntity<Map<String, String>> productNotAvailable(ProductNotAvailableException exception) {
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
                .body(Map.of("error", "PRODUCT_NOT_AVAILABLE", "message", exception.getMessage()));
    }

    @ExceptionHandler(ProductCatalogueUnavailableException.class)
    public ResponseEntity<Map<String, String>> catalogueUnavailable(ProductCatalogueUnavailableException exception) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("error", "PRODUCT_CATALOGUE_UNAVAILABLE", "message", exception.getMessage()));
    }

    @ExceptionHandler(IdempotencyConflictException.class)
    public ResponseEntity<Map<String, String>> idempotencyConflict(IdempotencyConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(Map.of("error", "IDEMPOTENCY_KEY_REUSED", "message", exception.getMessage()));
    }

    @ExceptionHandler(IllegalOrderStateException.class)
    public ResponseEntity<Map<String, String>> invalidTransition(IllegalOrderStateException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(Map.of("error", "INVALID_ORDER_STATE", "message", exception.getMessage()));
    }
}
