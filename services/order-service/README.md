# KARVIO Order Service

Java 21 / Spring Boot 3.5.7 microservice foundation for the order lifecycle.

## Local run
```bash
export ORDER_MONGODB_URI='mongodb://localhost:27017/karvio_orders'
mvn spring-boot:run
```

The service listens on port 8084 by default.

## Initial endpoints
- `POST /api/v1/orders` — create an order; accepts optional `Idempotency-Key`.
- `GET /api/v1/orders/{orderId}` — retrieve an order.
- `PATCH /api/v1/orders/{orderId}/status?status=CONFIRMED` — internal status transition foundation.
- `GET /actuator/health` — health probe.

## Important integration and security boundaries
This service is intentionally not routed through the API Gateway and is not connected to the live Node checkout. Before any production exposure:
1. Derive customer identity from a verified JWT; never trust a caller-supplied customerId.
2. Resolve product names and prices server-side from Product Service; never trust client-supplied price snapshots.
3. Enforce role-based order ownership and restrict status transitions to authorized internal actors.
4. Add a unique customer/idempotency-key constraint with atomic handling, plus integration tests for concurrent requests.
5. Add inventory reservation, payment authorization, transactional outbox/events, cancellation/refund policy and audit logging.

This is a staging foundation, not production-ready order processing.
