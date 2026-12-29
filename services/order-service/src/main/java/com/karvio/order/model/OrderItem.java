package com.karvio.order.model;

import java.math.BigDecimal;

public record OrderItem(
        String productId,
        String productName,
        BigDecimal unitPrice,
        int quantity
) {
    public BigDecimal lineTotal() {
        return unitPrice.multiply(BigDecimal.valueOf(quantity));
    }
}
