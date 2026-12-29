# KARVIO API Gateway

Java 21 / Spring Boot 3.5.7 / Spring Cloud Gateway foundation.

## Local run

```bash
mvn spring-boot:run
```

The gateway listens on port 8082 by default. Configure upstreams with:

- `KARVIO_PRODUCT_SERVICE_URI` (default `http://localhost:8081`)
- `KARVIO_LEGACY_API_URI` (default `http://localhost:5000`)
- `KARVIO_IDENTITY_SERVICE_URI` (default `http://localhost:8083`)
- `KARVIO_ORDER_SERVICE_URI` (default `http://localhost:8084`)

## Initial route ownership

- `/api/v1/products/**` -> isolated Java Product Service.
- `/java/identity/**` -> Java Identity Service; gateway strips `/java/identity` before forwarding.
- `/java/orders/**` -> Java Order Service; gateway strips `/java/orders` before forwarding.
- `/api/v1/orders/**`, `/api/v1/sellers/**`, `/api/v1/admin/**`, `/api/v1/health` -> existing Node API.

The gateway is not connected to production traffic. The Product Service is read-only and is not yet a drop-in replacement for every legacy product endpoint. Do not change the production frontend API URL until response compatibility, authentication, CORS, rate limiting, staging tests and rollback are reviewed.

Health is exposed at `/actuator/health`. No credentials, database writes, payment processing or cloud resources are configured here.

## Isolated Java service routes

Local examples (with the gateway on port 8082):

- `POST http://localhost:8082/java/identity/api/v1/auth/register`
- `POST http://localhost:8082/java/identity/api/v1/auth/login`
- `POST http://localhost:8082/java/orders/api/v1/orders` (Bearer JWT required)
- `GET http://localhost:8082/java/orders/api/v1/orders/me` (Bearer JWT required)

The gateway prefixes are intentionally separate from the existing public `/api/v1/**` Node routes. This avoids silently replacing current production route ownership. Do not expose the Java service ports directly to the public internet; use the gateway/private network and configure CORS and edge rate limits at the deployment boundary.
