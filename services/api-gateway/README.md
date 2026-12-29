# KARVIO API Gateway

Java 21 / Spring Boot 3.5.7 / Spring Cloud Gateway foundation.

## Local run

```bash
mvn spring-boot:run
```

The gateway listens on port 8082 by default. Configure upstreams with:

- `KARVIO_PRODUCT_SERVICE_URI` (default `http://localhost:8081`)
- `KARVIO_LEGACY_API_URI` (default `http://localhost:5000`)

## Initial route ownership

- `/api/v1/products/**` -> isolated Java Product Service.
- `/api/v1/orders/**`, `/api/v1/sellers/**`, `/api/v1/admin/**`, `/api/v1/health` -> existing Node API.

The gateway is not connected to production traffic. The Product Service is read-only and is not yet a drop-in replacement for every legacy product endpoint. Do not change the production frontend API URL until response compatibility, authentication, CORS, rate limiting, staging tests and rollback are reviewed.

Health is exposed at `/actuator/health`. No credentials, database writes, payment processing or cloud resources are configured here.