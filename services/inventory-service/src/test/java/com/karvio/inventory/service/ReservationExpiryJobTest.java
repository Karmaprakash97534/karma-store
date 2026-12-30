package com.karvio.inventory.service;

import static org.mockito.Mockito.*;

import com.karvio.inventory.model.InventoryRepository;
import com.karvio.inventory.model.InventoryStock;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

class ReservationExpiryJobTest {
    @Test void releasesExpiredActiveReservationsOnly() {
        InventoryRepository repository = mock(InventoryRepository.class);
        InventoryService inventory = mock(InventoryService.class);
        InventoryStock stock = new InventoryStock("SKU-1", 3);
        stock.getReservations().put("expired", new InventoryStock.ReservationEntry(
            "r-expired", 2, "ACTIVE", Instant.now().minusSeconds(600), Instant.now().minusSeconds(60)));
        stock.getReservations().put("released", new InventoryStock.ReservationEntry(
            "r-released", 1, "RELEASED", Instant.now().minusSeconds(600), Instant.now().minusSeconds(60)));
        when(repository.findAll()).thenReturn(List.of(stock));

        new ReservationExpiryJob(repository, inventory).releaseExpiredReservations();

        verify(inventory).release(argThat(request -> request.reservationId().equals("r-expired")));
        verify(inventory, never()).release(argThat(request -> request.reservationId().equals("r-released")));
    }
}