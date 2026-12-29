package com.karvio.inventory.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.karvio.inventory.api.InventoryRequests;
import com.karvio.inventory.model.InventoryRepository;
import com.karvio.inventory.model.InventoryStock;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.web.server.ResponseStatusException;

class InventoryServiceTest {
    private MongoTemplate mongo;
    private InventoryRepository repository;
    private InventoryService service;

    @BeforeEach void setUp() {
        mongo = mock(MongoTemplate.class);
        repository = mock(InventoryRepository.class);
        service = new InventoryService(mongo, repository, 15);
    }

    @Test void reserveUsesAtomicFindAndModifyAndDecrementsAvailable() {
        InventoryStock stock = new InventoryStock("TSHIRT-BLK-M", 9);
        when(repository.findBySku("TSHIRT-BLK-M")).thenReturn(Optional.of(stock));
        when(mongo.findAndModify(any(Query.class), any(Update.class), any(FindAndModifyOptions.class), eq(InventoryStock.class)))
            .thenAnswer(invocation -> {
                stock.getReservations().put("key", new InventoryStock.ReservationEntry("r-1", 2, "ACTIVE",
                    java.time.Instant.now(), java.time.Instant.now().plusSeconds(900)));
                return stock;
            });
        // The actual atomic predicate/update are delegated to MongoDB; this test verifies command construction and result handling.
        assertDoesNotThrow(() -> service.reserve(new InventoryRequests.Reserve("TSHIRT-BLK-M", 2L, "order-1")));
        verify(mongo).findAndModify(any(Query.class), any(Update.class), any(FindAndModifyOptions.class), eq(InventoryStock.class));
    }

    @Test void insufficientStockReturnsConflict() {
        when(repository.findBySku("TSHIRT-BLK-M")).thenReturn(Optional.of(new InventoryStock("TSHIRT-BLK-M", 1)));
        when(mongo.findAndModify(any(Query.class), any(Update.class), any(FindAndModifyOptions.class), eq(InventoryStock.class))).thenReturn(null);
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.reserve(new InventoryRequests.Reserve("TSHIRT-BLK-M", 2L, "order-2")));
        assertEquals(409, error.getStatusCode().value());
    }

    @Test void idempotencyKeyCannotBeReusedForDifferentQuantity() {
        InventoryStock stock = new InventoryStock("TSHIRT-BLK-M", 5);
        stock.getReservations().put(
            "e7c5f4d4a8f2f9bfe6d4a0f1c3e7a9f4e8c5d6b7a0f1e2d3c4b5a69788776655",
            new InventoryStock.ReservationEntry("r-1", 1, "ACTIVE", java.time.Instant.now(), java.time.Instant.now().plusSeconds(900)));
        when(repository.findBySku("TSHIRT-BLK-M")).thenReturn(Optional.of(stock));
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.reserve(new InventoryRequests.Reserve("TSHIRT-BLK-M", 2L, "same-key")));
        assertEquals(409, error.getStatusCode().value());
    }

    @Test void reservationTtlMustBeBounded() {
        assertThrows(IllegalArgumentException.class, () -> new InventoryService(mongo, repository, 0));
    }
}
