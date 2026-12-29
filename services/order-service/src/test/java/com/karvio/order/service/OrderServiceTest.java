package com.karvio.order.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import com.karvio.order.api.OrderRequests.CreateOrderRequest;
import com.karvio.order.api.OrderRequests.ItemRequest;
import com.karvio.order.catalogue.ProductCatalogueClient;
import com.karvio.order.catalogue.ProductCatalogueClient.CatalogueProduct;
import com.karvio.order.catalogue.ProductUnavailableException;
import com.karvio.order.model.OrderDocument;
import com.karvio.order.model.OrderStatus;
import com.karvio.order.repository.OrderRepository;

@ExtendWith(MockitoExtension.class)
class OrderServiceTest {
    @Mock OrderRepository repository;
    @Mock ProductCatalogueClient catalogue;
    private OrderService service;

    @BeforeEach
    void setUp() {
        service = new OrderService(repository, catalogue);
    }

    @Test
    void createsOrderUsingAuthenticatedCustomerAndCataloguePrices() {
        var request = new CreateOrderRequest(List.of(
                new ItemRequest("p-1", 2),
                new ItemRequest("p-2", 1)));
        when(catalogue.getApprovedProduct("p-1")).thenReturn(product("p-1", "Cotton Shirt", "499.00"));
        when(catalogue.getApprovedProduct("p-2")).thenReturn(product("p-2", "Belt", "199.00"));
        when(repository.save(any(OrderDocument.class))).thenAnswer(invocation -> invocation.getArgument(0));

        OrderDocument created = service.create(request, "customer@example.com", "request-123");

        assertEquals("customer@example.com", created.getCustomerId());
        assertEquals(new BigDecimal("1197.00"), created.getTotalAmount());
        assertEquals(OrderStatus.PLACED, created.getStatus());
        assertEquals("Cotton Shirt", created.getItems().get(0).productName());
        assertEquals(new BigDecimal("499.00"), created.getItems().get(0).unitPrice());
        assertEquals(2, created.getItems().size());
        assertEquals("request-123", created.getIdempotencyKey());
        verify(repository).save(any(OrderDocument.class));
    }

    @Test
    void doesNotSaveOrderWhenProductIsUnavailable() {
        when(catalogue.getApprovedProduct("retired-product"))
                .thenThrow(new ProductUnavailableException("retired-product"));
        var request = new CreateOrderRequest(List.of(new ItemRequest("retired-product", 1)));

        assertThrows(ProductUnavailableException.class,
                () -> service.create(request, "customer@example.com", null));
        verify(repository, never()).save(any(OrderDocument.class));
    }

    @Test
    void returnsExistingOrderForRepeatedIdempotencyKeyAndAuthenticatedCustomer() {
        var request = new CreateOrderRequest(List.of(new ItemRequest("p-1", 1)));
        var existing = new OrderDocument("customer@example.com", "request-123", List.of(), BigDecimal.ZERO, Instant.now());
        when(repository.findByCustomerIdAndIdempotencyKey("customer@example.com", "request-123")).thenReturn(Optional.of(existing));

        assertSame(existing, service.create(request, "customer@example.com", "request-123"));
        verify(repository, never()).save(any(OrderDocument.class));
        verifyNoInteractions(catalogue);
    }

    @Test
    void rejectsAccessToAnotherCustomersOrder() {
        var order = new OrderDocument("owner@example.com", null, List.of(), BigDecimal.ZERO, Instant.now());
        when(repository.findById("order-private")).thenReturn(Optional.of(order));

        assertThrows(OrderNotFoundException.class,
                () -> service.getByIdForCustomer("order-private", "attacker@example.com"));
    }

    @Test
    void listsOnlyTheAuthenticatedCustomersOrders() {
        var own = List.of(new OrderDocument("customer@example.com", null, List.of(), BigDecimal.ZERO, Instant.now()));
        when(repository.findAllByCustomerIdOrderByCreatedAtDesc("customer@example.com")).thenReturn(own);

        assertEquals(own, service.getCustomerOrders("customer@example.com"));
        verify(repository).findAllByCustomerIdOrderByCreatedAtDesc("customer@example.com");
    }

    @Test
    void rejectsStatusChangeFromDeliveredOrder() {
        var delivered = new OrderDocument("customer-1", null, List.of(), BigDecimal.ZERO, Instant.now());
        delivered.updateStatus(OrderStatus.DELIVERED, Instant.now());
        when(repository.findById("order-1")).thenReturn(Optional.of(delivered));

        assertThrows(IllegalOrderStateException.class,
                () -> service.updateStatus("order-1", OrderStatus.CANCELLED));
        verify(repository, never()).save(any(OrderDocument.class));
    }

    @Test
    void rejectsSkippingOrderLifecycleStages() {
        var placed = new OrderDocument("customer-1", null, List.of(), BigDecimal.ZERO, Instant.now());
        when(repository.findById("order-2")).thenReturn(Optional.of(placed));

        assertThrows(IllegalOrderStateException.class,
                () -> service.updateStatus("order-2", OrderStatus.SHIPPED));
        verify(repository, never()).save(any(OrderDocument.class));
    }

    @Test
    void allowsValidOrderLifecycleTransition() {
        var placed = new OrderDocument("customer-1", null, List.of(), BigDecimal.ZERO, Instant.now());
        when(repository.findById("order-3")).thenReturn(Optional.of(placed));
        when(repository.save(any(OrderDocument.class))).thenAnswer(invocation -> invocation.getArgument(0));

        OrderDocument updated = service.updateStatus("order-3", OrderStatus.CONFIRMED);

        assertEquals(OrderStatus.CONFIRMED, updated.getStatus());
        verify(repository).save(placed);
    }

    @Test
    void throwsWhenOrderDoesNotExist() {
        when(repository.findById("missing")).thenReturn(Optional.empty());
        assertThrows(OrderNotFoundException.class, () -> service.getById("missing"));
    }

    private CatalogueProduct product(String id, String name, String price) {
        return new CatalogueProduct(id, name, name.toLowerCase().replace(' ', '-'),
                "KARVIO", "fashion", new BigDecimal(price), true, "approved");
    }
}
