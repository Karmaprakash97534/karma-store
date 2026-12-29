package com.karvio.order.service;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Service;
import com.karvio.order.api.OrderRequests.CreateOrderRequest;
import com.karvio.order.api.OrderRequests.ItemRequest;
import com.karvio.order.model.OrderDocument;
import com.karvio.order.model.OrderItem;
import com.karvio.order.model.OrderStatus;
import com.karvio.order.repository.OrderRepository;

@Service
public class OrderService {
    private final OrderRepository repository;

    public OrderService(OrderRepository repository) {
        this.repository = repository;
    }

    public OrderDocument create(CreateOrderRequest request, String idempotencyKey) {
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            var existing = repository.findByCustomerIdAndIdempotencyKey(request.customerId(), idempotencyKey);
            if (existing.isPresent()) return existing.get();
        }

        List<OrderItem> items = request.items().stream()
                .map(this::toOrderItem)
                .toList();
        BigDecimal total = items.stream()
                .map(OrderItem::lineTotal)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Instant now = Instant.now();
        return repository.save(new OrderDocument(request.customerId(), normalizeKey(idempotencyKey), items, total, now));
    }

    public OrderDocument getById(String orderId) {
        return repository.findById(orderId)
                .orElseThrow(() -> new OrderNotFoundException(orderId));
    }

    public OrderDocument updateStatus(String orderId, OrderStatus status) {
        OrderDocument order = getById(orderId);
        if (order.getStatus() == OrderStatus.CANCELLED || order.getStatus() == OrderStatus.DELIVERED) {
            throw new IllegalOrderStateException("A terminal order cannot be updated");
        }
        if (status == OrderStatus.PLACED) {
            throw new IllegalOrderStateException("An order cannot be moved back to PLACED");
        }
        order.updateStatus(status, Instant.now());
        return repository.save(order);
    }

    private OrderItem toOrderItem(ItemRequest item) {
        return new OrderItem(item.productId(), item.productName(), item.unitPrice(), item.quantity());
    }

    private String normalizeKey(String key) {
        return key == null || key.isBlank() ? null : key.trim();
    }
}
