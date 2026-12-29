package com.karvio.gateway;

import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ServiceFallbackController {
    @GetMapping("/fallback/service-unavailable")
    public ResponseEntity<Map<String, Object>> serviceUnavailable() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of(
                "error", "UPSTREAM_SERVICE_UNAVAILABLE",
                "message", "The requested service is temporarily unavailable. Please retry shortly.",
                "retryable", true
        ));
    }
}