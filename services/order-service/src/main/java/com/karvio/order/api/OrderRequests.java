package com.karvio.order.api;

import java.util.List;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;

public final class OrderRequests {
    private OrderRequests() {}

    public record CreateOrderRequest(
            @NotEmpty List<@Valid ItemRequest> items
    ) {}

    /** Client-supplied names and prices are intentionally not accepted. */
    public record ItemRequest(
            @NotBlank String productId,
            @Min(1) int quantity
    ) {}
}
