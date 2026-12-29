package com.karvio.order.model;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

@Document("orders")
public class OrderDocument {
    @Id
    private String id;
    @Indexed
    private String customerId;
    @Indexed
    private String idempotencyKey;
    private List<OrderItem> items;
    private BigDecimal totalAmount;
    private OrderStatus status;
    private Instant createdAt;
    private Instant updatedAt;

    public OrderDocument() {}

    public OrderDocument(String customerId, String idempotencyKey, List<OrderItem> items,
                         BigDecimal totalAmount, Instant now) {
        this.customerId = customerId;
        this.idempotencyKey = idempotencyKey;
        this.items = List.copyOf(items);
        this.totalAmount = totalAmount;
        this.status = OrderStatus.PLACED;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public String getId() { return id; }
    public String getCustomerId() { return customerId; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public List<OrderItem> getItems() { return items; }
    public BigDecimal getTotalAmount() { return totalAmount; }
    public OrderStatus getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }

    public void updateStatus(OrderStatus status, Instant now) {
        this.status = status;
        this.updatedAt = now;
    }
}
