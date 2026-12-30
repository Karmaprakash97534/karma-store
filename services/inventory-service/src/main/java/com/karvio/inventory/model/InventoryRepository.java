package com.karvio.inventory.model;

import java.util.Optional;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface InventoryRepository extends MongoRepository<InventoryStock, String> {
    Optional<InventoryStock> findBySku(String sku);
}