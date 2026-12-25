package com.karvio.catalog;

import java.math.BigDecimal;

public record ProductSummary(
        String id,
        String title,
        String category,
        BigDecimal price,
        boolean inStock
) {}
