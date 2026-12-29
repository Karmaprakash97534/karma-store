package com.karvio.order.api;

import java.math.BigDecimal;
import java.util.List;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

public final class OrderRequests {
    private OrderRequests() {}

    public record CreateOrderRequest(
            @NotBlank String customerId,
            @NotEmpty List<@Valid ItemRequest> items
    ) {}

    public record ItemRequest(
            @NotBlank String productId,
            @NotBlank String productName,
            @NotNull @DecimalMin("0.01") BigDecimal unitPrice,
            @Min(1) int quantity
    ) {}
}
