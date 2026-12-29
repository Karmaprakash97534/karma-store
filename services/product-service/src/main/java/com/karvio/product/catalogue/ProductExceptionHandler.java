package com.karvio.product.catalogue;

import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class ProductExceptionHandler {
    @ExceptionHandler(ProductUnavailableException.class)
    public ResponseEntity<Map<String, String>> notFound(ProductUnavailableException exception) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(Map.of("error", "PRODUCT_NOT_FOUND", "message", exception.getMessage()));
    }
}
