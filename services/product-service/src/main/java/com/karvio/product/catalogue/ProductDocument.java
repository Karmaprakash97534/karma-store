package com.karvio.product.catalogue;

import java.math.BigDecimal;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

@Document(collection = "products")
public record ProductDocument(
        @Id String id,
        String name,
        String slug,
        String brand,
        String category,
        BigDecimal price,
        boolean active,
        String approvalStatus
) { }