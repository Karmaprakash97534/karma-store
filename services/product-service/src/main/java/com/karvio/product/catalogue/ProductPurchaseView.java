package com.karvio.product.catalogue;

import java.math.BigDecimal;

/** Minimal trusted product data exposed for server-side checkout pricing. */
public record ProductPurchaseView(String id, String name, BigDecimal price) {
    static ProductPurchaseView from(ProductDocument product) {
        return new ProductPurchaseView(product.id(), product.name(), product.price());
    }
}
