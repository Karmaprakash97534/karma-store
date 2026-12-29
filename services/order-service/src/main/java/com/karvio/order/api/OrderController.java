package com.karvio.order.api;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import com.karvio.order.api.OrderRequests.CreateOrderRequest;
import com.karvio.order.model.OrderDocument;
import com.karvio.order.model.OrderStatus;
import com.karvio.order.service.OrderService;

@RestController
@RequestMapping("/api/v1/orders")
public class OrderController {
    private final OrderService orderService;

    public OrderController(OrderService orderService) {
        this.orderService = orderService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public OrderDocument create(@Valid @RequestBody CreateOrderRequest request,
                                @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
        return orderService.create(request, idempotencyKey);
    }

    @GetMapping("/{orderId}")
    public OrderDocument getById(@PathVariable String orderId) {
        return orderService.getById(orderId);
    }

    @PatchMapping("/{orderId}/status")
    public OrderDocument updateStatus(@PathVariable String orderId, @RequestParam OrderStatus status) {
        return orderService.updateStatus(orderId, status);
    }
}
