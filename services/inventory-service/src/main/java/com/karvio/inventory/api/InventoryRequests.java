package com.karvio.inventory.api;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;

public final class InventoryRequests {
    private InventoryRequests() {}

    public record CreateStock(@NotBlank String sku, @NotNull @Min(0) Long quantity) {}
    public record Reserve(@NotBlank String sku, @NotNull @Min(1) Long quantity,
                          @NotBlank String idempotencyKey) {}
    public record Release(@NotBlank String sku, @NotBlank String reservationId) {}
    public record ReservationResult(String reservationId, String sku, long quantity,
                                    String status, Instant expiresAt,
                                    long available, long reserved) {}
    public record StockView(String sku, long available, long reserved) {}
}