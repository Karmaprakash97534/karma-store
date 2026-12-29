package com.karvio.paymentservice.web;

import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.karvio.paymentservice.security.RazorpaySignatureVerifier;
import com.karvio.paymentservice.service.PaymentWebhookService;

@RestController
@RequestMapping("/api/v1/payments/webhooks")
public class RazorpayWebhookController {
    private final PaymentWebhookService webhookService;
    private final ObjectMapper objectMapper;
    private final String webhookSecret;

    public RazorpayWebhookController(
            PaymentWebhookService webhookService,
            ObjectMapper objectMapper,
            @Value("${karvio.payment.razorpay.webhook-secret:}") String webhookSecret) {
        this.webhookService = webhookService;
        this.objectMapper = objectMapper;
        this.webhookSecret = webhookSecret;
    }

    @PostMapping("/razorpay")
    public ResponseEntity<Map<String, String>> receive(
            @RequestBody String rawBody,
            @RequestHeader(value = "X-Razorpay-Signature", required = false) String signature) {
        if (!RazorpaySignatureVerifier.verify(rawBody, signature, webhookSecret)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("status", "invalid_signature"));
        }

        try {
            Map<?, ?> payload = objectMapper.readValue(rawBody, Map.class);
            Object eventId = payload.get("id");
            Object eventType = payload.get("event");
            if (!(eventId instanceof String id) || id.isBlank()
                    || !(eventType instanceof String type) || type.isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("status", "invalid_event"));
            }

            boolean recorded = webhookService.recordIfNew(id, type);
            return ResponseEntity.accepted().body(Map.of(
                    "status", recorded ? "received" : "duplicate"));
        } catch (JsonProcessingException ex) {
            return ResponseEntity.badRequest().body(Map.of("status", "invalid_json"));
        }
    }
}
