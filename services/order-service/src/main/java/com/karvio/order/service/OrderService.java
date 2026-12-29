package com.karvio.order.service;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Service;
import com.karvio.order.api.OrderRequests.CreateOrderRequest;
import com.karvio.order.api.OrderRequests.ItemRequest;
import com.karvio.order.catalogue.ProductCatalogueClient;
import com.karvio.order.catalogue.ProductCatalogueClient.CatalogueProduct;
import com.karvio.order.model.OrderDocument;
import com.karvio.order.model.OrderItem;
import com.karvio.order.model.OrderStatus;
import com.karvio.order.repository.OrderRepository;

@Service
public class OrderService {
    private final OrderRepository repository;
    private final ProductCatalogueClient catalogue;

    public OrderService(OrderRepository repository, ProductCatalogueClient catalogue) {
        this.repository = repository;
        this.catalogue = catalogue;
    }

    public OrderDocument create(CreateOrderRequest request, String authenticatedCustomerId, String idempotencyKey) {
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            var existing = repository.findByCustomerIdAndIdempotencyKey(authenticatedCustomerId, idempotencyKey.trim());
            if (existing.isPresent()) return existing.get();
        }

        List<OrderItem> items = request.items().stream()
                .map(this::resolveTrustedOrderItem)
                .toList();
        BigDecimal total = items.stream()
                .map(OrderItem::lineTotal)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Instant now = Instant.now();
        return repository.save(new OrderDocument(authenticatedCustomerId, normalizeKey(idempotencyKey), items, total, now));
    }

    private OrderItem resolveTrustedOrderItem(ItemRequest item) {
        CatalogueProduct product = catalogue.getApprovedProduct(item.productId());
        return new OrderItem(product.id(), product.name(), product.price(), item.quantity());
    }

    public OrderDocument getById(String orderId) {
        return repository.findById(orderId)
                .orElseThrow(() -> new OrderNotFoundException(orderId));
    }

    public OrderDocument getByIdForCustomer(String orderId, String authenticatedCustomerId) {
        OrderDocument order = getById(orderId);
        if (!order.getCustomerId().equals(authenticatedCustomerId)) {
            throw new OrderNotFoundException(orderId);
        }
        return order;
    }

    public List<OrderDocument> getCustomerOrders(String authenticatedCustomerId) {
        return repository.findAllByCustomerIdOrderByCreatedAtDesc(authenticatedCustomerId);
    }

    public OrderDocument updateStatus(String orderId, OrderStatus status) {
        OrderDocument order = getById(orderId);
        boolean allowed = switch (order.getStatus()) {
            case PLACED -> status == OrderStatus.CONFIRMED || status == OrderStatus.CANCELLED;
            case CONFIRMED -> status == OrderStatus.PACKED || status == OrderStatus.CANCELLED;
            case PACKED -> status == OrderStatus.SHIPPED;
            case SHIPPED -> status == OrderStatus.DELIVERED;
            case DELIVERED, CANCELLED -> false;
        };
        if (!allowed) {
            throw new IllegalOrderStateException("Invalid order transition: " + order.getStatus() + " -> " + status);
        }
        order.updateStatus(status, Instant.now());
        return repository.save(order);
    }

    private String normalizeKey(String key) {
        return key == null || key.isBlank() ? null : key.trim();
    }
}
