package com.karvio.inventory.service;

import com.karvio.inventory.api.InventoryRequests;
import com.karvio.inventory.model.InventoryStock;
import com.karvio.inventory.model.InventoryStock.ReservationEntry;
import com.karvio.inventory.model.InventoryRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class InventoryService {
    private final MongoTemplate mongo;
    private final InventoryRepository repository;
    private final long reservationTtlMinutes;

    public InventoryService(MongoTemplate mongo, InventoryRepository repository,
            @Value("${karvio.inventory.reservation-ttl-minutes:15}") long ttlMinutes) {
        if (ttlMinutes < 1 || ttlMinutes > 1440) throw new IllegalArgumentException("Reservation TTL must be between 1 and 1440 minutes.");
        this.mongo = mongo;
        this.repository = repository;
        this.reservationTtlMinutes = ttlMinutes;
    }

    public InventoryRequests.StockView create(InventoryRequests.CreateStock request) {
        String sku = normalizeSku(request.sku());
        if (repository.findBySku(sku).isPresent()) throw new ResponseStatusException(HttpStatus.CONFLICT, "Stock record already exists.");
        try {
            InventoryStock saved = repository.save(new InventoryStock(sku, request.quantity()));
            return view(saved);
        } catch (DuplicateKeyException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Stock record already exists.");
        }
    }

    public InventoryRequests.StockView get(String rawSku) {
        InventoryStock stock = repository.findBySku(normalizeSku(rawSku))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "SKU not found."));
        return view(stock);
    }

    public InventoryRequests.ReservationResult reserve(InventoryRequests.Reserve request) {
        String sku = normalizeSku(request.sku());
        String key = digest(request.idempotencyKey().trim());
        InventoryStock current = repository.findBySku(sku)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "SKU not found."));
        ReservationEntry existing = current.getReservations().get(key);
        if (existing != null) {
            if (existing.quantity() != request.quantity()) throw new ResponseStatusException(HttpStatus.CONFLICT, "Idempotency key was already used with a different quantity.");
            if ("ACTIVE".equals(existing.status()) && existing.expiresAt().isAfter(Instant.now())) return result(current, existing);
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This idempotency key has already been consumed.");
        }

        Instant now = Instant.now();
        Instant expiry = now.plus(reservationTtlMinutes, ChronoUnit.MINUTES);
        String reservationId = UUID.randomUUID().toString();
        String base = "reservations." + key;
        Query query = Query.query(Criteria.where("sku").is(sku)
            .and("available").gte(request.quantity())
            .and(base).exists(false));
        Update update = new Update()
            .inc("available", -request.quantity())
            .inc("reserved", request.quantity())
            .set(base + ".reservationId", reservationId)
            .set(base + ".quantity", request.quantity())
            .set(base + ".status", "ACTIVE")
            .set(base + ".createdAt", now)
            .set(base + ".expiresAt", expiry)
            .set("updatedAt", now);
        InventoryStock updated = mongo.findAndModify(query, update,
            FindAndModifyOptions.options().returnNew(true), InventoryStock.class);
        if (updated == null) {
            InventoryStock latest = repository.findBySku(sku)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "SKU not found."));
            ReservationEntry raced = latest.getReservations().get(key);
            if (raced != null) {
                if (raced.quantity() != request.quantity()) throw new ResponseStatusException(HttpStatus.CONFLICT, "Idempotency key was already used with a different quantity.");
                if ("ACTIVE".equals(raced.status()) && raced.expiresAt().isAfter(Instant.now())) return result(latest, raced);
                throw new ResponseStatusException(HttpStatus.CONFLICT, "This idempotency key has already been consumed.");
            }
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Insufficient available stock.");
        }
        return result(updated, updated.getReservations().get(key));
    }

    public InventoryRequests.StockView release(InventoryRequests.Release request) {
        String sku = normalizeSku(request.sku());
        String reservationId = request.reservationId().trim();
        InventoryStock stock = repository.findBySku(sku)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "SKU not found."));
        String key = stock.getReservations().entrySet().stream()
            .filter(entry -> entry.getValue().reservationId().equals(reservationId))
            .map(java.util.Map.Entry::getKey).findFirst()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Reservation not found."));
        String base = "reservations." + key;
        Query query = Query.query(Criteria.where("sku").is(sku).and(base + ".status").is("ACTIVE"));
        Update update = new Update().inc("available", stock.getReservations().get(key).quantity())
            .inc("reserved", -stock.getReservations().get(key).quantity())
            .set(base + ".status", "RELEASED").set("updatedAt", Instant.now());
        InventoryStock updated = mongo.findAndModify(query, update,
            FindAndModifyOptions.options().returnNew(true), InventoryStock.class);
        if (updated == null) return get(sku); // Already released: idempotent no-op.
        return view(updated);
    }

    private String normalizeSku(String sku) {
        String value = sku.trim().toUpperCase(java.util.Locale.ROOT);
        if (!value.matches("[A-Z0-9][A-Z0-9._-]{0,63}")) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid SKU format.");
        return value;
    }

    private String digest(String key) {
        if (key.isBlank() || key.length() > 200) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Idempotency key must contain 1 to 200 characters.");
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 is unavailable.", ex);
        }
    }

    private InventoryRequests.StockView view(InventoryStock stock) {
        return new InventoryRequests.StockView(stock.getSku(), stock.getAvailable(), stock.getReserved());
    }

    private InventoryRequests.ReservationResult result(InventoryStock stock, ReservationEntry entry) {
        return new InventoryRequests.ReservationResult(entry.reservationId(), stock.getSku(),
            entry.quantity(), entry.status(), entry.expiresAt(), stock.getAvailable(), stock.getReserved());
    }
}