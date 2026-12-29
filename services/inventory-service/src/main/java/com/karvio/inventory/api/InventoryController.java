package com.karvio.inventory.api;

import com.karvio.inventory.service.InventoryService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/inventory")
public class InventoryController {
    private final InventoryService inventory;
    public InventoryController(InventoryService inventory) { this.inventory = inventory; }

    @PostMapping("/stock")
    @ResponseStatus(HttpStatus.CREATED)
    public InventoryRequests.StockView create(@Valid @RequestBody InventoryRequests.CreateStock request) {
        return inventory.create(request);
    }

    @GetMapping("/{sku}")
    public InventoryRequests.StockView get(@PathVariable String sku) { return inventory.get(sku); }

    @PostMapping("/reservations")
    @ResponseStatus(HttpStatus.CREATED)
    public InventoryRequests.ReservationResult reserve(@Valid @RequestBody InventoryRequests.Reserve request) {
        return inventory.reserve(request);
    }

    @PostMapping("/reservations/release")
    public InventoryRequests.StockView release(@Valid @RequestBody InventoryRequests.Release request) {
        return inventory.release(request);
    }
}