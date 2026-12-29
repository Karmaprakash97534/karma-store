# KARVIO API Gateway

Java 21 / Spring Boot 3.5.7 / Spring Cloud Gateway with Eureka service discovery.

## Local run

Start MongoDB and the Discovery Server first, then start Identity, Product and Order services, and finally the Gateway. Each Java service registers itself with Eureka on port 8761 by default.

```bash
# In separate terminals:
cd services/discovery-server && mvn spring-boot:run
cd services/identity-service && mvn spring-boot:run
cd services/product-service && mvn spring-boot:run
cd services/order-service && mvn spring-boot:run
cd services/api-gateway && mvn spring-boot:run
```

Default ports: Eureka 8761, Product 8081, Gateway 8082, Identity 8083, Order 8084. Configure the registry address with `EUREKA_SERVER_URL` (default `http://localhost:8761/eureka/`). Set `KARVIO_DISCOVERY_ENABLED=false` only for isolated local troubleshooting; the gateway's `lb://` routes require discovery to be enabled and registered instances to be healthy.

## Initial route ownership

- `/api/v1/products/**` -> `karvio-product-service` through Eureka.
- `/java/identity/**` -> `karvio-identity-service`; gateway strips `/java/identity` before forwarding.
- `/java/orders/**` -> `karvio-order-service`; gateway strips `/java/orders` before forwarding.
- `/api/v1/orders/**`, `/api/v1/sellers/**`, `/api/v1/admin/**`, `/api/v1/health` -> existing Node API using `KARVIO_LEGACY_API_URI` (default `http://localhost:5000`).

Java routes are protected by per-service Resilience4j circuit breakers and a 4-second time limiter. When an upstream route fails, the gateway forwards to `/fallback/service-unavailable`, which returns HTTP 503 with a retryable error payload. This is a controlled failure response, not an automatic retry.\n\nThe gateway is not connected to production traffic. The Product Service is read-only and is not yet a drop-in replacement for every legacy product endpoint. Do not change the production frontend API URL until response compatibility, authentication, CORS, rate limiting, staging tests and rollback are reviewed.

Health is exposed at `/actuator/health`. The Eureka registry/dashboard and all service ports must remain on private networking; do not expose them publicly. Configure unique secrets, MongoDB URIs, CORS and edge rate limits in each deployment environment.

## Isolated Java service routes

Local examples (with the gateway on port 8082):

- `POST http://localhost:8082/java/identity/api/v1/auth/register`
- `POST http://localhost:8082/java/identity/api/v1/auth/login`
- `POST http://localhost:8082/java/orders/api/v1/orders` (Bearer JWT required)
- `GET http://localhost:8082/java/orders/api/v1/orders/me` (Bearer JWT required)

The gateway prefixes are intentionally separate from the existing public `/api/v1/**` Node routes. This avoids silently replacing current production route ownership.
