package com.karvio.order.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.dao.DuplicateKeyException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import com.karvio.order.api.OrderRequests.CreateOrderRequest;
import com.karvio.order.api.OrderRequests.ItemRequest;
import com.karvio.order.api.OrderPaymentUpdateRequest;
import com.karvio.order.api.InternalOrderPaymentController;
import org.springframework.web.server.ResponseStatusException;
import com.karvio.order.catalogue.ProductPricingClient;
import com.karvio.order.model.OrderDocument;
import com.karvio.order.model.OrderStatus;
import com.karvio.order.model.OrderPaymentStatus;
import org.springframework.test.util.ReflectionTestUtils;
import com.karvio.order.repository.OrderRepository;

@ExtendWith(MockitoExtension.class)
class OrderServiceTest {
    @Mock OrderRepository repository;
    @Mock ProductPricingClient productPricingClient;
    private OrderService service;

    @BeforeEach
    void setUp() {
        service = new OrderService(repository, productPricingClient);
    }

    @Test
    void createsOrderUsingAuthenticatedCustomerAndCataloguePrices() {
        var request = new CreateOrderRequest(List.of(
                new ItemRequest("p-1", 2), new ItemRequest("p-2", 1)));
        when(productPricingClient.getPurchasableProduct("p-1"))
                .thenReturn(new ProductPricingClient.ProductPrice("p-1", "Cotton Shirt", new BigDecimal("499.00")));
        when(productPricingClient.getPurchasableProduct("p-2"))
                .thenReturn(new ProductPricingClient.ProductPrice("p-2", "Belt", new BigDecimal("199.00")));
        when(repository.save(any(OrderDocument.class))).thenAnswer(invocation -> invocation.getArgument(0));

        OrderDocument created = service.create(request, "customer@example.com", "request-123");

        assertEquals("customer@example.com", created.getCustomerId());
        assertEquals(new BigDecimal("1197.00"), created.getTotalAmount());
        assertEquals("Cotton Shirt", created.getItems().get(0).productName());
        assertEquals(new BigDecimal("499.00"), created.getItems().get(0).unitPrice());
        assertEquals(OrderStatus.PLACED, created.getStatus());
        assertEquals(2, created.getItems().size());
        assertEquals("request-123", created.getIdempotencyKey());
        verify(repository).save(any(OrderDocument.class));
    }

    @Test
    void rejectsLegacyIdempotencyRecordWithoutRequestFingerprint() {
        var request = new CreateOrderRequest(List.of(new ItemRequest("p-1", 1)));
        var existing = new OrderDocument("customer@example.com", "request-123", List.of(), BigDecimal.ZERO, java.time.Instant.now());
        when(repository.findByCustomerIdAndIdempotencyKey("customer@example.com", "request-123")).thenReturn(Optional.of(existing));

        assertThrows(IdempotencyConflictException.class,
                () -> service.create(request, "customer@example.com", "request-123"));
        verifyNoInteractions(productPricingClient);
        verify(repository, never()).save(any(OrderDocument.class));
    }

    @Test
    void doesNotSaveOrderWhenProductIsUnavailable() {
        var request = new CreateOrderRequest(List.of(new ItemRequest("missing-product", 1)));
        when(productPricingClient.getPurchasableProduct("missing-product"))
                .thenThrow(new ProductNotAvailableException("missing-product"));

        assertThrows(ProductNotAvailableException.class,
                () -> service.create(request, "customer@example.com", null));
        verify(repository, never()).save(any(OrderDocument.class));
    }

    @Test
    void doesNotSaveOrderWhenCatalogueIsUnavailable() {
        var request = new CreateOrderRequest(List.of(new ItemRequest("p-1", 1)));
        when(productPricingClient.getPurchasableProduct("p-1"))
                .thenThrow(new ProductCatalogueUnavailableException("catalogue down"));

        assertThrows(ProductCatalogueUnavailableException.class,
                () -> service.create(request, "customer@example.com", null));
        verify(repository, never()).save(any(OrderDocument.class));
    }


    @Test
    void replaysSameRequestWithSameIdempotencyKey() {
        var request = new CreateOrderRequest(List.of(new ItemRequest("p-1", 2)));
        when(productPricingClient.getPurchasableProduct("p-1"))
                .thenReturn(new ProductPricingClient.ProductPrice("p-1", "Shirt", new BigDecimal("100.00")));
        when(repository.findByCustomerIdAndIdempotencyKey("customer@example.com", "retry-1"))
                .thenReturn(Optional.empty());
        when(repository.save(any(OrderDocument.class))).thenAnswer(invocation -> invocation.getArgument(0));

        OrderDocument first = service.create(request, "customer@example.com", "retry-1");
        when(repository.findByCustomerIdAndIdempotencyKey("customer@example.com", "retry-1"))
                .thenReturn(Optional.of(first));

        OrderDocument replay = service.create(request, "customer@example.com", "retry-1");

        assertSame(first, replay);
        verify(repository, times(1)).save(any(OrderDocument.class));
        verify(productPricingClient, times(1)).getPurchasableProduct("p-1");
    }

    @Test
    void rejectsDifferentPayloadForPreviouslyUsedIdempotencyKey() {
        var originalRequest = new CreateOrderRequest(List.of(new ItemRequest("p-1", 1)));
        var changedRequest = new CreateOrderRequest(List.of(new ItemRequest("p-1", 3)));
        when(productPricingClient.getPurchasableProduct("p-1"))
                .thenReturn(new ProductPricingClient.ProductPrice("p-1", "Shirt", new BigDecimal("100.00")));
        when(repository.findByCustomerIdAndIdempotencyKey("customer@example.com", "retry-2"))
                .thenReturn(Optional.empty());
        when(repository.save(any(OrderDocument.class))).thenAnswer(invocation -> invocation.getArgument(0));

        OrderDocument first = service.create(originalRequest, "customer@example.com", "retry-2");
        when(repository.findByCustomerIdAndIdempotencyKey("customer@example.com", "retry-2"))
                .thenReturn(Optional.of(first));

        assertThrows(IdempotencyConflictException.class,
                () -> service.create(changedRequest, "customer@example.com", "retry-2"));
        verify(repository, times(1)).save(any(OrderDocument.class));
    }

    @Test
    void recoversConcurrentDuplicateInsertByReturningWinningOrder() {
        var request = new CreateOrderRequest(List.of(new ItemRequest("p-1", 1)));
        when(productPricingClient.getPurchasableProduct("p-1"))
                .thenReturn(new ProductPricingClient.ProductPrice("p-1", "Shirt", new BigDecimal("100.00")));
        when(repository.findByCustomerIdAndIdempotencyKey("customer@example.com", "race-1"))
                .thenReturn(Optional.empty(), Optional.empty());
        when(repository.save(any(OrderDocument.class)))
                .thenAnswer(invocation -> invocation.getArgument(0))
                .thenThrow(new DuplicateKeyException("unique idempotency key"));
        
        OrderDocument winner = service.create(request, "customer@example.com", "race-1");
        when(repository.findByCustomerIdAndIdempotencyKey("customer@example.com", "race-1"))
                .thenReturn(Optional.empty(), Optional.of(winner));

        OrderDocument replay = service.create(request, "customer@example.com", "race-1");

        assertSame(winner, replay);
        verify(repository, times(2)).save(any(OrderDocument.class));
    }

    @Test
    void rejectsIdempotencyKeysLongerThan128Characters() {
        var request = new CreateOrderRequest(List.of(new ItemRequest("p-1", 1)));
        assertThrows(IllegalArgumentException.class,
                () -> service.create(request, "customer@example.com", "x".repeat(129)));
        verifyNoInteractions(productPricingClient);
        verifyNoInteractions(repository);
    }

    @Test
    void rejectsAccessToAnotherCustomersOrder() {
        var order = new OrderDocument("owner@example.com", null, List.of(), BigDecimal.ZERO, java.time.Instant.now());
        when(repository.findById("order-private")).thenReturn(Optional.of(order));
        assertThrows(OrderNotFoundException.class,
                () -> service.getByIdForCustomer("order-private", "attacker@example.com"));
    }

    @Test
    void listsOnlyTheAuthenticatedCustomersOrders() {
        var own = List.of(new OrderDocument("customer@example.com", null, List.of(), BigDecimal.ZERO, java.time.Instant.now()));
        when(repository.findAllByCustomerIdOrderByCreatedAtDesc("customer@example.com")).thenReturn(own);
        assertEquals(own, service.getCustomerOrders("customer@example.com"));
        verify(repository).findAllByCustomerIdOrderByCreatedAtDesc("customer@example.com");
    }

    @Test
    void rejectsStatusChangeFromDeliveredOrder() {
        var delivered = new OrderDocument("customer-1", null, List.of(), BigDecimal.ZERO, java.time.Instant.now());
        delivered.updateStatus(OrderStatus.DELIVERED, java.time.Instant.now());
        when(repository.findById("order-1")).thenReturn(Optional.of(delivered));
        assertThrows(IllegalOrderStateException.class,
                () -> service.updateStatus("order-1", OrderStatus.CANCELLED));
        verify(repository, never()).save(any(OrderDocument.class));
    }

    @Test
    void rejectsSkippingOrderLifecycleStages() {
        var placed = new OrderDocument("customer-1", null, List.of(), BigDecimal.ZERO, java.time.Instant.now());
        when(repository.findById("order-2")).thenReturn(Optional.of(placed));
        assertThrows(IllegalOrderStateException.class,
                () -> service.updateStatus("order-2", OrderStatus.SHIPPED));
        verify(repository, never()).save(any(OrderDocument.class));
    }

    @Test
    void allowsValidOrderLifecycleTransition() {
        var placed = new OrderDocument("customer-1", null, List.of(), BigDecimal.ZERO, java.time.Instant.now());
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

    @Test
    void capturedPaymentSynchronizesAtomicallyUsingIntegerPaise() {
        var order = new OrderDocument("customer-1", null, List.of(), new BigDecimal("1197.00"), java.time.Instant.now());
        when(repository.findById("order-pay-1")).thenReturn(Optional.of(order));
        when(repository.transitionPaymentStatus(eq("order-pay-1"),
                eq(java.util.Set.of(OrderPaymentStatus.PENDING, OrderPaymentStatus.AUTHORIZED, OrderPaymentStatus.FAILED)),
                eq(OrderPaymentStatus.CAPTURED), eq("pay_1"))).thenReturn(true);

        OrderDocument result = service.synchronizePayment("order-pay-1",
                new OrderPaymentUpdateRequest("pay_1", 119700, "INR", "CAPTURED"));

        assertSame(order, result);
        verify(repository).transitionPaymentStatus(eq("order-pay-1"), any(), eq(OrderPaymentStatus.CAPTURED), eq("pay_1"));
    }

    @Test
    void rejectsPaymentAmountMismatchBeforeUpdatingOrder() {
        var order = new OrderDocument("customer-1", null, List.of(), new BigDecimal("1197.00"), java.time.Instant.now());
        when(repository.findById("order-pay-2")).thenReturn(Optional.of(order));

        assertThrows(IllegalOrderStateException.class, () -> service.synchronizePayment("order-pay-2",
                new OrderPaymentUpdateRequest("pay_1", 119701, "INR", "CAPTURED")));
        verify(repository, never()).transitionPaymentStatus(any(), any(), any(), any());
    }

    @Test
    void lateFailureCallbackDoesNotDowngradeCapturedOrder() {
        var order = new OrderDocument("customer-1", null, List.of(), new BigDecimal("1197.00"), java.time.Instant.now());
        ReflectionTestUtils.setField(order, "paymentStatus", OrderPaymentStatus.CAPTURED);
        ReflectionTestUtils.setField(order, "providerPaymentId", "pay_1");
        when(repository.findById("order-pay-3")).thenReturn(Optional.of(order));

        OrderDocument result = service.synchronizePayment("order-pay-3",
                new OrderPaymentUpdateRequest("pay_1", 119700, "INR", "FAILED"));

        assertEquals(OrderPaymentStatus.CAPTURED, result.getPaymentStatus());
        verify(repository, never()).transitionPaymentStatus(any(), any(), any(), any());
    }

    @Test
    void captureCanSupersedePreviouslyRecordedFailure() {
        var order = new OrderDocument("customer-1", null, List.of(), new BigDecimal("1197.00"), java.time.Instant.now());
        ReflectionTestUtils.setField(order, "paymentStatus", OrderPaymentStatus.FAILED);
        ReflectionTestUtils.setField(order, "providerPaymentId", "pay_1");
        when(repository.findById("order-pay-4")).thenReturn(Optional.of(order));
        when(repository.transitionPaymentStatus(eq("order-pay-4"),
                eq(java.util.Set.of(OrderPaymentStatus.PENDING, OrderPaymentStatus.AUTHORIZED, OrderPaymentStatus.FAILED)),
                eq(OrderPaymentStatus.CAPTURED), eq("pay_1"))).thenReturn(true);

        service.synchronizePayment("order-pay-4",
                new OrderPaymentUpdateRequest("pay_1", 119700, "INR", "CAPTURED"));

        verify(repository).transitionPaymentStatus(eq("order-pay-4"), any(), eq(OrderPaymentStatus.CAPTURED), eq("pay_1"));
    }

    @Test
    void paymentCallbackRejectsMissingServiceToken() {
        var controller = new InternalOrderPaymentController(service, "configured-service-secret");
        var request = new OrderPaymentUpdateRequest("pay_1", 10000, "INR", "CAPTURED");

        var error = assertThrows(ResponseStatusException.class,
                () -> controller.synchronizePayment("order-1", null, request));

        assertEquals(401, error.getStatusCode().value());
        verifyNoInteractions(repository);
    }

    @Test
    void paymentCallbackRejectsIncorrectServiceToken() {
        var controller = new InternalOrderPaymentController(service, "configured-service-secret");
        var request = new OrderPaymentUpdateRequest("pay_1", 10000, "INR", "CAPTURED");

        var error = assertThrows(ResponseStatusException.class,
                () -> controller.synchronizePayment("order-1", "wrong-token", request));

        assertEquals(401, error.getStatusCode().value());
        verifyNoInteractions(repository);
    }

    @Test
    void paymentCallbackRejectsEveryTokenWhenServiceSecretIsNotConfigured() {
        var controller = new InternalOrderPaymentController(service, "");
        var request = new OrderPaymentUpdateRequest("pay_1", 10000, "INR", "CAPTURED");

        var error = assertThrows(ResponseStatusException.class,
                () -> controller.synchronizePayment("order-1", "any-token", request));

        assertEquals(401, error.getStatusCode().value());
        verifyNoInteractions(repository);
    }


    @Test
    void paymentCallbackAcceptsConfiguredServiceTokenAndSynchronizesCapturedPayment() {
        var controller = new InternalOrderPaymentController(service, "configured-service-secret");
        var order = new OrderDocument("customer-1", null, List.of(), new BigDecimal("100.00"), java.time.Instant.now());
        when(repository.findById("order-callback-valid")).thenReturn(Optional.of(order));
        when(repository.transitionPaymentStatus(eq("order-callback-valid"),
                eq(java.util.Set.of(OrderPaymentStatus.PENDING, OrderPaymentStatus.AUTHORIZED, OrderPaymentStatus.FAILED)),
                eq(OrderPaymentStatus.CAPTURED), eq("pay_callback_1"))).thenReturn(true);

        OrderDocument result = controller.synchronizePayment(
                "order-callback-valid",
                "configured-service-secret",
                new OrderPaymentUpdateRequest("pay_callback_1", 10000, "INR", "CAPTURED"));

        assertSame(order, result);
        verify(repository).transitionPaymentStatus(eq("order-callback-valid"), any(),
                eq(OrderPaymentStatus.CAPTURED), eq("pay_callback_1"));
    }

}
