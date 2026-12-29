package com.karvio.paymentservice.domain;

import java.time.Instant;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

/** Stores a minimal receipt so duplicate provider webhook deliveries can be recognized. */
@Document(collection = "payment_webhook_events")
public class PaymentWebhookEvent {
    @Id
    private String id;

    @Indexed(unique = true)
    private String eventId;

    private String eventType;
    private Instant receivedAt;

    protected PaymentWebhookEvent() {}

    public PaymentWebhookEvent(String eventId, String eventType, Instant receivedAt) {
        this.eventId = eventId;
        this.eventType = eventType;
        this.receivedAt = receivedAt;
    }

    public String getId() { return id; }
    public String getEventId() { return eventId; }
    public String getEventType() { return eventType; }
    public Instant getReceivedAt() { return receivedAt; }
}
