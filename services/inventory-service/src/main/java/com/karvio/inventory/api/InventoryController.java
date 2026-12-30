package com.karvio.inventory.api;

import com.karvio.inventory.service.InventoryService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/inventory")
public class InventoryController {
    private final InventoryService inventory;
    public InventoryController(InventoryService inventory) { this.inventory = inventory; }

    @PreAuthorize("hasAnyRole('ADMIN', 'SELLER')")
    @PostMapping("/stock")
    @ResponseStatus(HttpStatus.CREATED)
    public InventoryRequests.StockView create(@Valid @RequestBody InventoryRequests.CreateStock request) {
        return inventory.create(request);
    }

    @GetMapping("/{sku}")
    public InventoryRequests.StockView get(@PathVariable String sku) { return inventory.get(sku); }

    @PreAuthorize("hasAnyRole('ADMIN', 'SERVICE')")
    @PostMapping("/reservations")
    @ResponseStatus(HttpStatus.CREATED)
    public InventoryRequests.ReservationResult reserve(@Valid @RequestBody InventoryRequests.Reserve request) {
        return inventory.reserve(request);
    }

    @PreAuthorize("hasAnyRole('ADMIN', 'SERVICE')")
    @PostMapping("/reservations/release")
    public InventoryRequests.StockView release(@Valid @RequestBody InventoryRequests.Release request) {
        return inventory.release(request);
    }
}