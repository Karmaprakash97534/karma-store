package com.karvio.order.model;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

@Document("orders")
@CompoundIndex(name = "uniq_customer_idempotency_key", def = "{'customerId': 1, 'idempotencyKey': 1}", unique = true, partialFilter = "{'idempotencyKey': {'$type': 'string'}}")
public class OrderDocument {
    @Id
    private String id;
    @Indexed
    private String customerId;
    @Indexed
    private String idempotencyKey;
    private String requestFingerprint;
    private List<OrderItem> items;
    private BigDecimal totalAmount;
    private OrderStatus status;
    private OrderPaymentStatus paymentStatus = OrderPaymentStatus.PENDING;
    private String providerPaymentId;
    private Instant createdAt;
    private Instant updatedAt;

    public OrderDocument() {}

    public OrderDocument(String customerId, String idempotencyKey, List<OrderItem> items,
                         BigDecimal totalAmount, Instant now) {
        this(customerId, idempotencyKey, null, items, totalAmount, now);
    }

    public OrderDocument(String customerId, String idempotencyKey, String requestFingerprint,
                         List<OrderItem> items, BigDecimal totalAmount, Instant now) {
        this.customerId = customerId;
        this.idempotencyKey = idempotencyKey;
        this.requestFingerprint = requestFingerprint;
        this.items = List.copyOf(items);
        this.totalAmount = totalAmount;
        this.status = OrderStatus.PLACED;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public String getId() { return id; }
    public String getCustomerId() { return customerId; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public String getRequestFingerprint() { return requestFingerprint; }
    public List<OrderItem> getItems() { return items; }
    public BigDecimal getTotalAmount() { return totalAmount; }
    public OrderStatus getStatus() { return status; }
    public OrderPaymentStatus getPaymentStatus() { return paymentStatus; }
    public String getProviderPaymentId() { return providerPaymentId; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }

    public void updateStatus(OrderStatus status, Instant now) {
        this.status = status;
        this.updatedAt = now;
    }
}
