package com.karvio.order.service;

import java.math.BigDecimal;
import java.time.Instant;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import com.karvio.order.api.OrderRequests.CreateOrderRequest;
import com.karvio.order.api.OrderRequests.ItemRequest;
import com.karvio.order.api.OrderPaymentUpdateRequest;
import com.karvio.order.catalogue.ProductPricingClient;
import com.karvio.order.model.OrderDocument;
import com.karvio.order.model.OrderItem;
import com.karvio.order.model.OrderStatus;
import com.karvio.order.model.OrderPaymentStatus;
import com.karvio.order.repository.OrderRepository;

@Service
public class OrderService {
    private final OrderRepository repository;
    private final ProductPricingClient productPricingClient;

    public OrderService(OrderRepository repository, ProductPricingClient productPricingClient) {
        this.repository = repository;
        this.productPricingClient = productPricingClient;
    }

    public OrderDocument create(CreateOrderRequest request, String authenticatedCustomerId, String idempotencyKey) {
        String normalizedKey = normalizeKey(idempotencyKey);
        if (normalizedKey != null && normalizedKey.length() > 128) {
            throw new IllegalArgumentException("Idempotency-Key must not exceed 128 characters");
        }
        String fingerprint = requestFingerprint(request);
        if (normalizedKey != null) {
            var existing = repository.findByCustomerIdAndIdempotencyKey(authenticatedCustomerId, normalizedKey);
            if (existing.isPresent()) return resolveExisting(existing.get(), fingerprint);
        }

        List<OrderItem> items = request.items().stream().map(this::toOrderItem).toList();
        BigDecimal total = items.stream()
                .map(OrderItem::lineTotal)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Instant now = Instant.now();
        OrderDocument order = new OrderDocument(authenticatedCustomerId, normalizedKey, fingerprint, items, total, now);
        try {
            return repository.save(order);
        } catch (DuplicateKeyException duplicate) {
            if (normalizedKey == null) throw duplicate;
            return repository.findByCustomerIdAndIdempotencyKey(authenticatedCustomerId, normalizedKey)
                    .map(existing -> resolveExisting(existing, fingerprint))
                    .orElseThrow(() -> duplicate);
        }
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

    /**
     * Applies trusted Payment Service callbacks with an atomic MongoDB compare-and-set.
     * Amounts are compared in integer paise; browser-provided amounts are never accepted.
     */
    public OrderDocument synchronizePayment(String orderId, OrderPaymentUpdateRequest request) {
        OrderDocument order = getById(orderId);
        long expectedPaise;
        try {
            expectedPaise = order.getTotalAmount().movePointRight(2).longValueExact();
        } catch (ArithmeticException exception) {
            throw new IllegalOrderStateException("Order total cannot be represented in paise");
        }
        if (request.amountPaise() != expectedPaise || !"INR".equals(request.currency())) {
            throw new IllegalOrderStateException("Payment amount or currency does not match order");
        }
        if (order.getProviderPaymentId() != null
                && !order.getProviderPaymentId().equals(request.providerPaymentId())) {
            throw new IllegalOrderStateException("Provider payment ID does not match order");
        }

        OrderPaymentStatus next = OrderPaymentStatus.valueOf(request.status());
        if (next == OrderPaymentStatus.CAPTURED) {
            if (order.getPaymentStatus() == OrderPaymentStatus.CAPTURED) return order;
            boolean changed = repository.transitionPaymentStatus(orderId,
                    Set.of(OrderPaymentStatus.PENDING, OrderPaymentStatus.AUTHORIZED, OrderPaymentStatus.FAILED),
                    next, request.providerPaymentId());
            if (!changed) {
                OrderDocument latest = getById(orderId);
                if (latest.getPaymentStatus() == OrderPaymentStatus.CAPTURED
                        && request.providerPaymentId().equals(latest.getProviderPaymentId())) return latest;
                throw new IllegalOrderStateException("Order payment state changed concurrently");
            }
            return getById(orderId);
        }

        // A late failure callback is a no-op after capture and cannot reverse paid orders.
        if (order.getPaymentStatus() == OrderPaymentStatus.CAPTURED
                || order.getPaymentStatus() == OrderPaymentStatus.FAILED) return order;
        boolean changed = repository.transitionPaymentStatus(orderId,
                Set.of(OrderPaymentStatus.PENDING, OrderPaymentStatus.AUTHORIZED),
                next, request.providerPaymentId());
        if (!changed) {
            OrderDocument latest = getById(orderId);
            if (latest.getPaymentStatus() == OrderPaymentStatus.CAPTURED
                    || (latest.getPaymentStatus() == OrderPaymentStatus.FAILED
                    && request.providerPaymentId().equals(latest.getProviderPaymentId()))) return latest;
            throw new IllegalOrderStateException("Order payment state changed concurrently");
        }
        return getById(orderId);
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

    private OrderItem toOrderItem(ItemRequest item) {
        if (item.quantity() < 1) throw new IllegalArgumentException("Quantity must be at least 1");
        var product = productPricingClient.getPurchasableProduct(item.productId());
        return new OrderItem(product.id(), product.name(), product.price(), item.quantity());
    }

    private OrderDocument resolveExisting(OrderDocument existing, String fingerprint) {
        if (existing.getRequestFingerprint() == null || !existing.getRequestFingerprint().equals(fingerprint)) {
            throw new IdempotencyConflictException();
        }
        return existing;
    }

    private String requestFingerprint(CreateOrderRequest request) {
        StringBuilder canonical = new StringBuilder();
        for (ItemRequest item : request.items()) {
            String productId = item.productId().trim();
            canonical.append(productId.length()).append(':').append(productId)
                    .append(':').append(item.quantity()).append(';');
        }
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(canonical.toString().getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
    }

    private String normalizeKey(String key) {
        return key == null || key.isBlank() ? null : key.trim();
    }
}
