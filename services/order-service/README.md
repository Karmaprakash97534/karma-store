# KARVIO Order Service

Java 21 / Spring Boot 3.5.7 microservice for authenticated order ownership and order lifecycle.

## Local run
```bash
export ORDER_MONGODB_URI='mongodb://localhost:27017/karvio_orders'
export KARVIO_JWT_SECRET='<same-secret-configured-for-Identity-Service>'
mvn spring-boot:run
```

The service listens on port 8084 by default. The JWT secret must be identical to Identity Service's secret and supplied through deployment secrets, never committed.

## Authenticated endpoints
- `POST /api/v1/orders` — create an order; accepts optional `Idempotency-Key`. Customer identity comes from the verified JWT subject, not the request body.
- `GET /api/v1/orders/me` — list the authenticated customer's orders.
- `GET /api/v1/orders/{orderId}` — retrieve only the authenticated customer's own order; other customers' orders return 404.
- `PATCH /api/v1/orders/{orderId}/status?status=CONFIRMED` — ADMIN role only.
- `GET /actuator/health` — public health probe.

## Remaining production gates
1. Resolve product names and prices server-side from Product Service; client-supplied item snapshots are still accepted and must not be treated as trusted.
2. Add a unique customer/idempotency-key constraint with atomic handling and concurrency integration tests.
3. Add inventory reservation, payment authorization, transactional outbox/events, cancellation/refund policy and audit logging.
4. Configure the same strong JWT secret in both services via AWS Secrets Manager or equivalent; rotate secrets with a planned key strategy.
5. Route through the API Gateway only after gateway JWT validation and downstream trust boundaries are verified.

This service is not yet connected to live Node checkout and is not production-ready.
