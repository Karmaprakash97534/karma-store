package com.karvio.inventory.model;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

@Document("inventory_stock")
public class InventoryStock {
    @Id
    private String id;
    @Indexed(unique = true)
    private String sku;
    private long available;
    private long reserved;
    private Map<String, ReservationEntry> reservations = new HashMap<>();
    private Instant updatedAt;

    protected InventoryStock() {}

    public InventoryStock(String sku, long available) {
        this.sku = sku;
        this.available = available;
        this.reserved = 0;
        this.updatedAt = Instant.now();
    }

    public String getId() { return id; }
    public String getSku() { return sku; }
    public long getAvailable() { return available; }
    public long getReserved() { return reserved; }
    public Map<String, ReservationEntry> getReservations() { return reservations; }
    public Instant getUpdatedAt() { return updatedAt; }

    public record ReservationEntry(String reservationId, long quantity, String status,
                                   Instant createdAt, Instant expiresAt) {}
}