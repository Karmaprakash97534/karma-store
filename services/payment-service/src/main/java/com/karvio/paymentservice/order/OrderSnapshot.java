package com.karvio.paymentservice.order;

import java.math.BigDecimal;

public record OrderSnapshot(
        String id,
        String customerId,
        BigDecimal totalAmount,
        String status
) {}
