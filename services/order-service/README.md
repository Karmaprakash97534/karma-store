# KARVIO Order Service

Java 21 / Spring Boot 3.5.7 order lifecycle microservice.

## Endpoints

- `GET /actuator/health` — health check.
- `POST /api/v1/orders` — create an order for the authenticated customer.
- `GET /api/v1/orders/me` — list the authenticated customer's orders.
- `GET /api/v1/orders/{orderId}` — read an order owned by the authenticated customer.
- `PATCH /api/v1/orders/{orderId}/status` — ADMIN-only lifecycle update.

All order endpoints except health require an Identity Service JWT. The JWT subject is the customer identity; clients cannot choose a customer ID.

## Trusted checkout pricing

The create request accepts only product IDs and quantities:

```json
{
  "items": [
    { "productId": "catalogue-product-id", "quantity": 2 }
  ]
}
```

The Order Service calls the Product Service at `PRODUCT_SERVICE_URL` (default `http://localhost:8081`) and uses the returned approved product name and price. Client-supplied product names and prices are not part of the request contract. Totals are calculated by the Order Service. Missing/unapproved products return 422; catalogue outages return 503. The internal purchase lookup requires the shared `PRODUCT_SERVICE_TOKEN` in the `X-Karvio-Service-Token` header. The HTTP client uses bounded connect/read timeouts (`PRODUCT_SERVICE_CONNECT_TIMEOUT`, default 2s; `PRODUCT_SERVICE_READ_TIMEOUT`, default 3s). Configure the same high-entropy `PRODUCT_SERVICE_TOKEN` in both Order Service and Product Service. Product Service currently exposes a read-only catalogue and does not contain stock quantities, so inventory reservation and availability checks are not implemented.

## Run

Requires JDK 21, Maven 3.9+, MongoDB, and the Product Service.

```bash
mvn test
mvn spring-boot:run
```

Configure `ORDER_MONGODB_URI`, `PRODUCT_SERVICE_URL`, `PRODUCT_SERVICE_TOKEN`, and the same strong `KARVIO_JWT_SECRET` used by Identity Service through the environment. Set `PRODUCT_SERVICE_TOKEN` to the identical high-entropy secret in Product Service. Never commit credentials.

## Production gates still open

- Protect Product Service service-to-service access and configure network policy.
- Add inventory quantities/reservation and payment orchestration.
- Add a unique compound idempotency constraint with atomic concurrency handling.
- Add resilience policy, bounded timeouts, tracing, and service health/dependency monitoring.
- Do not route live customer checkout to this service until end-to-end tests, data migration, and deployment/cutover are complete.
