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
    private Instant processedAt;

    protected PaymentWebhookEvent() {}

    public PaymentWebhookEvent(String eventId, String eventType, String rawPayload, Instant receivedAt) {
        if (eventId == null || eventId.isBlank()) throw new IllegalArgumentException("eventId is required");
        if (eventType == null || eventType.isBlank()) throw new IllegalArgumentException("eventType is required");
        if (rawPayload == null || rawPayload.isBlank()) throw new IllegalArgumentException("rawPayload is required");
        this.eventId = eventId;
        this.eventType = eventType;
        this.rawPayload = rawPayload;
        this.receivedAt = receivedAt;
        this.processingStatus = WebhookProcessingStatus.RECEIVED;
        this.processingAttempts = 0;
    }

    public String getId() { return id; }
    public String getEventId() { return eventId; }
    public String getEventType() { return eventType; }
    public String getRawPayload() { return rawPayload; }
    public WebhookProcessingStatus getProcessingStatus() { return processingStatus; }
    public int getProcessingAttempts() { return processingAttempts; }
    public String getLastProcessingError() { return lastProcessingError; }
    public Instant getReceivedAt() { return receivedAt; }
    public Instant getProcessedAt() { return processedAt; }
}
