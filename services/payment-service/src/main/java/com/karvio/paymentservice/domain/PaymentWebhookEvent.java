package com.karvio.paymentservice.domain;

import java.time.Instant;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

/** Stores verified webhook content for durable, idempotent asynchronous processing. */
@Document(collection = "payment_webhook_events")
public class PaymentWebhookEvent {
    @Id private String id;
    @Indexed(unique = true) private String eventId;
    private String eventType;
    private String rawPayload;
    private WebhookProcessingStatus processingStatus;
    private int processingAttempts;
    private String lastProcessingError;
    private Instant receivedAt;
    private Instant claimedAt;
    private String claimToken;
    private Instant nextAttemptAt;
    private Instant processedAt;

    protected PaymentWebhookEvent() {}

    public PaymentWebhookEvent(String eventId, String eventType, String rawPayload, Instant receivedAt) {
        if (eventId == null || eventId.isBlank()) throw new IllegalArgumentException("eventId is required");
        if (eventType == null || eventType.isBlank()) throw new IllegalArgumentException("eventType is required");
        if (rawPayload == null || rawPayload.isBlank()) throw new IllegalArgumentException("rawPayload is required");
        if (receivedAt == null) throw new IllegalArgumentException("receivedAt is required");
        this.eventId = eventId;
        this.eventType = eventType;
        this.rawPayload = rawPayload;
        this.receivedAt = receivedAt;
        this.nextAttemptAt = receivedAt;
        this.processingStatus = WebhookProcessingStatus.RECEIVED;
        this.processingAttempts = 0;
    }

    /** Domain helper for tests and non-atomic workflows; Mongo claims set token atomically. */
    public void markProcessing(Instant claimedAt) {
        if (processingStatus != WebhookProcessingStatus.RECEIVED
                && processingStatus != WebhookProcessingStatus.RETRYABLE_FAILURE) {
            throw new IllegalStateException("Only received or retryable events can be processed");
        }
        if (claimedAt == null) throw new IllegalArgumentException("claimedAt is required");
        this.processingStatus = WebhookProcessingStatus.PROCESSING;
        this.processingAttempts++;
        this.claimedAt = claimedAt;
        this.nextAttemptAt = null;
    }

    public void markProcessed(Instant processedAt) {
        requireProcessing();
        if (processedAt == null) throw new IllegalArgumentException("processedAt is required");
        this.processingStatus = WebhookProcessingStatus.PROCESSED;
        this.processedAt = processedAt;
        this.claimedAt = null;
        this.claimToken = null;
        this.lastProcessingError = null;
    }

    public void markRetryableFailure(String error, Instant nextAttemptAt) {
        requireProcessing();
        if (error == null || error.isBlank()) throw new IllegalArgumentException("error is required");
        if (nextAttemptAt == null) throw new IllegalArgumentException("nextAttemptAt is required");
        this.processingStatus = WebhookProcessingStatus.RETRYABLE_FAILURE;
        this.lastProcessingError = error;
        this.nextAttemptAt = nextAttemptAt;
        this.claimedAt = null;
        this.claimToken = null;
    }

    public void markDeadLetter(String error) {
        requireProcessing();
        if (error == null || error.isBlank()) throw new IllegalArgumentException("error is required");
        this.processingStatus = WebhookProcessingStatus.DEAD_LETTER;
        this.lastProcessingError = error;
        this.nextAttemptAt = null;
        this.claimedAt = null;
        this.claimToken = null;
    }

    private void requireProcessing() {
        if (processingStatus != WebhookProcessingStatus.PROCESSING) {
            throw new IllegalStateException("Webhook event is not being processed");
        }
    }

    public String getId() { return id; }
    public String getEventId() { return eventId; }
    public String getEventType() { return eventType; }
    public String getRawPayload() { return rawPayload; }
    public WebhookProcessingStatus getProcessingStatus() { return processingStatus; }
    public int getProcessingAttempts() { return processingAttempts; }
    public String getLastProcessingError() { return lastProcessingError; }
    public Instant getReceivedAt() { return receivedAt; }
    public Instant getClaimedAt() { return claimedAt; }
    public String getClaimToken() { return claimToken; }
    public Instant getNextAttemptAt() { return nextAttemptAt; }
    public Instant getProcessedAt() { return processedAt; }
}
