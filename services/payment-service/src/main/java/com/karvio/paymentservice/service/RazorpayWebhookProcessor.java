package com.karvio.paymentservice.service;

import java.time.Instant;
import java.util.Optional;
import java.util.Set;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.karvio.paymentservice.domain.Payment;
import com.karvio.paymentservice.domain.PaymentStatus;
import com.karvio.paymentservice.domain.PaymentWebhookEvent;
import com.karvio.paymentservice.repository.PaymentRepository;

/**
 * Consumes durably stored Razorpay webhook events. Provider signatures are verified
 * at ingress; this worker validates the signed payload against our persisted payment.
 */
@Component
public class RazorpayWebhookProcessor {
    private static final int BATCH_SIZE = 10;
    private final PaymentWebhookService webhookService;
    private final PaymentRepository paymentRepository;
    private final ObjectMapper objectMapper;
    private final OrderPaymentStatusClient orderPaymentStatusClient;

    public RazorpayWebhookProcessor(PaymentWebhookService webhookService,
                                    PaymentRepository paymentRepository,
                                    ObjectMapper objectMapper,
                                    OrderPaymentStatusClient orderPaymentStatusClient) {
        this.webhookService = webhookService;
        this.paymentRepository = paymentRepository;
        this.objectMapper = objectMapper;
        this.orderPaymentStatusClient = orderPaymentStatusClient;
    }

    @Scheduled(fixedDelayString = "${karvio.payment.webhook.poll-delay-ms:1000}")
    public void processDueEvents() {
        for (int i = 0; i < BATCH_SIZE; i++) {
            Optional<PaymentWebhookEvent> claimed = webhookService.claimNextDue();
            if (claimed.isEmpty()) return;
            processClaimed(claimed.get());
        }
    }

    void processClaimed(PaymentWebhookEvent event) {
        try {
            applyEvent(event);
            webhookService.markProcessed(event.getEventId(), event.getClaimToken());
        } catch (IllegalArgumentException | IllegalStateException permanentFailure) {
            webhookService.markDeadLetter(event.getEventId(), event.getClaimToken(),
                    safeMessage(permanentFailure));
        } catch (Exception transientFailure) {
            long delaySeconds = Math.min(900L, 1L << Math.min(event.getProcessingAttempts(), 9));
            webhookService.handleFailure(event, safeMessage(transientFailure),
                    Instant.now().plusSeconds(delaySeconds));
        }
    }

    private void applyEvent(PaymentWebhookEvent event) throws Exception {
        JsonNode root = objectMapper.readTree(event.getRawPayload());
        JsonNode entity = root.path("payload").path("payment").path("entity");
        String providerPaymentId = requiredText(entity, "id");
        String providerOrderId = requiredText(entity, "order_id");
        String currency = requiredText(entity, "currency");
        JsonNode amountNode = entity.path("amount");
        if (!amountNode.canConvertToLong() || amountNode.asLong() <= 0) {
            throw new IllegalArgumentException("Webhook amount is missing or invalid");
        }
        long amountPaise = amountNode.asLong();

        Payment payment = paymentRepository.findByProviderOrderId(providerOrderId)
                .orElseThrow(() -> new IllegalArgumentException("No payment matches provider order"));
        if (payment.getAmountPaise() != amountPaise || !payment.getCurrency().equals(currency)) {
            throw new IllegalArgumentException("Webhook amount or currency does not match payment");
        }
        if (payment.getProviderPaymentId() != null
                && !payment.getProviderPaymentId().equals(providerPaymentId)) {
            throw new IllegalArgumentException("Webhook provider payment ID does not match payment");
        }

        String eventType = event.getEventType();
        if ("payment.captured".equals(eventType)) {
            // Capture is authoritative even if a delayed failure webhook was processed first.
            boolean changed = paymentRepository.transitionFromStatuses(providerOrderId,
                    Set.of(PaymentStatus.CREATED, PaymentStatus.AUTHORIZED, PaymentStatus.FAILED),
                    PaymentStatus.CAPTURED, providerPaymentId);
            if (!changed && !isAlreadyInState(providerOrderId, providerPaymentId, PaymentStatus.CAPTURED)) {
                throw new IllegalStateException("Payment state changed concurrently; capture was not applied");
            }
            orderPaymentStatusClient.synchronize(payment.getOrderId(), payment.getAmountPaise(),
                    payment.getCurrency(), providerPaymentId, "CAPTURED");
            return;
        }
        if ("payment.failed".equals(eventType)) {
            // Conditional update excludes CAPTURED, so a late failure can never downgrade it.
            boolean changed = paymentRepository.transitionFromStatuses(providerOrderId,
                    Set.of(PaymentStatus.CREATED, PaymentStatus.AUTHORIZED),
                    PaymentStatus.FAILED, providerPaymentId);
            if (changed || isAlreadyInState(providerOrderId, providerPaymentId, PaymentStatus.FAILED)) {
                orderPaymentStatusClient.synchronize(payment.getOrderId(), payment.getAmountPaise(),
                        payment.getCurrency(), providerPaymentId, "FAILED");
                return;
            }
            if (isAlreadyInState(providerOrderId, providerPaymentId, PaymentStatus.CAPTURED)) {
                orderPaymentStatusClient.synchronize(payment.getOrderId(), payment.getAmountPaise(),
                        payment.getCurrency(), providerPaymentId, "CAPTURED");
                return;
            }
            throw new IllegalStateException("Payment state changed concurrently; failure was not applied");
        }
        throw new IllegalArgumentException("Unsupported Razorpay event type: " + eventType);
    }

    private boolean isAlreadyInState(String providerOrderId, String providerPaymentId, PaymentStatus status) {
        return paymentRepository.findByProviderOrderId(providerOrderId)
                .filter(payment -> payment.getStatus() == status)
                .filter(payment -> providerPaymentId.equals(payment.getProviderPaymentId()))
                .isPresent();
    }

    private static String requiredText(JsonNode node, String field) {
        JsonNode value = node.path(field);
        if (!value.isTextual() || value.asText().isBlank()) {
            throw new IllegalArgumentException("Webhook field is missing: " + field);
        }
        return value.asText();
    }

    private static String safeMessage(Exception exception) {
        String message = exception.getMessage();
        return message == null || message.isBlank()
                ? exception.getClass().getSimpleName()
                : message.substring(0, Math.min(message.length(), 500));
    }
}
