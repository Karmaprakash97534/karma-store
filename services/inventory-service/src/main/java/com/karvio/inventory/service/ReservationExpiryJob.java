package com.karvio.inventory.service;

import com.karvio.inventory.model.InventoryRepository;
import com.karvio.inventory.model.InventoryStock;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class ReservationExpiryJob {
    private static final Logger log = LoggerFactory.getLogger(ReservationExpiryJob.class);
    private final InventoryRepository repository;
    private final InventoryService inventory;

    public ReservationExpiryJob(InventoryRepository repository, InventoryService inventory) {
        this.repository = repository;
        this.inventory = inventory;
    }

    @Scheduled(fixedDelayString = "${karvio.inventory.expiry-scan-ms:30000}")
    public void releaseExpiredReservations() {
        Instant now = Instant.now();
        for (InventoryStock stock : repository.findAll()) {
            for (InventoryStock.ReservationEntry entry : stock.getReservations().values()) {
                if ("ACTIVE".equals(entry.status()) && !entry.expiresAt().isAfter(now)) {
                    try {
                        inventory.release(new com.karvio.inventory.api.InventoryRequests.Release(
                            stock.getSku(), entry.reservationId()));
                    } catch (RuntimeException ex) {
                        log.warn("Could not release expired reservation {} for SKU {}",
                            entry.reservationId(), stock.getSku(), ex);
                    }
                }
            }
        }
    }
}