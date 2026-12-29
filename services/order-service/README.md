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

The create request accepts only product IDs and quantities. Clients should send a stable `Idempotency-Key` (maximum 128 characters) for each checkout attempt:

```json
{
  "items": [
    { "productId": "catalogue-product-id", "quantity": 2 }
  ]
}
```

The Order Service calls the Product Service through Eureka using Spring Cloud LoadBalancer (`http://karvio-product-service` by default; override with `PRODUCT_SERVICE_URL` for isolated troubleshooting) and uses the returned approved product name and price. Client-supplied product names and prices are not part of the request contract. Totals are calculated by the Order Service. Missing/unapproved products return 422; catalogue outages return 503. The internal purchase lookup requires the shared `PRODUCT_SERVICE_TOKEN` in the `X-Karvio-Service-Token` header. The HTTP client uses bounded connect/read timeouts (`PRODUCT_SERVICE_CONNECT_TIMEOUT`, default 2s; `PRODUCT_SERVICE_READ_TIMEOUT`, default 3s). Configure the same high-entropy `PRODUCT_SERVICE_TOKEN` in both Order Service and Product Service. Product Service currently exposes a read-only catalogue and does not contain stock quantities, so inventory reservation and availability checks are not implemented.

When an idempotency key is supplied, the Order Service stores a SHA-256 fingerprint of the ordered product-ID/quantity payload. Repeating the same key and payload returns the original order; reusing that key with a different payload returns HTTP 409 (`IDEMPOTENCY_KEY_REUSED`). A unique partial compound MongoDB index on `(customerId, idempotencyKey)` closes concurrent insert races. Requests without an idempotency key remain supported for backward compatibility but are not protected against client retries.

## Run

Requires JDK 21, Maven 3.9+, MongoDB, Eureka Discovery Server, and the Product Service registered as `karvio-product-service`.

```bash
mvn test
mvn spring-boot:run
```

Configure `ORDER_MONGODB_URI`, `EUREKA_SERVER_URL`, `PRODUCT_SERVICE_URL` (only when overriding discovery), `PRODUCT_SERVICE_TOKEN`, and the same strong `KARVIO_JWT_SECRET` used by Identity Service through the environment. Set `PRODUCT_SERVICE_TOKEN` to the identical high-entropy secret in Product Service. Never commit credentials.

## Idempotency index rollout

MongoDB index creation is enabled for this service. Before deploying to an existing database, inspect the `orders` collection for duplicate non-null `(customerId, idempotencyKey)` pairs; remove/resolve duplicates before the unique index is created. Existing keyed orders without `requestFingerprint` fail closed with HTTP 409 on retry and require a controlled backfill or client reconciliation. Do not silently generate fingerprints for historical orders without verifying their original request payload.

## Production gates still open

- Add inventory quantities/reservation and payment orchestration.
- Add retry/circuit-breaker policy, tracing, and service dependency monitoring.
- Do not route live customer checkout to this service until end-to-end tests, data migration, and deployment/cutover are complete.
