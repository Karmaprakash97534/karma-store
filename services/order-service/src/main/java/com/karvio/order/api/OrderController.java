package com.karvio.order.api;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import jakarta.validation.Valid;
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
                                @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
                                Authentication authentication) {
        return orderService.create(request, authentication.getName(), idempotencyKey);
    }

    @GetMapping("/me")
    public List<OrderDocument> getMyOrders(Authentication authentication) {
        return orderService.getCustomerOrders(authentication.getName());
    }

    @GetMapping("/{orderId}")
    public OrderDocument getById(@PathVariable String orderId, Authentication authentication) {
        return orderService.getByIdForCustomer(orderId, authentication.getName());
    }

    @PreAuthorize("hasRole('ADMIN')")
    @PatchMapping("/{orderId}/status")
    public OrderDocument updateStatus(@PathVariable String orderId, @RequestParam OrderStatus status) {
        return orderService.updateStatus(orderId, status);
    }
}
