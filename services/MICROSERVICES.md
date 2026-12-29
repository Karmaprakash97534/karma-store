# KARVIO microservices stack

## Components and local ports

| Component | Default port | Responsibility |
|---|---:|---|
| API Gateway | 8082 | External entry point; routes to Java services and legacy Node API |
| Eureka Discovery Server | 8761 | Private service registry |
| Identity Service | 8083 | Registration, login and JWT issuance |
| Product Service | 8081 | Read-only catalogue and trusted purchase lookup |
| Order Service | 8084 | Customer orders, order status and payment callback state |
| MongoDB | 27017 (container only) | Separate databases for identity, catalogue and orders |

Java service traffic is routed by Eureka service IDs. Order Service uses Spring Cloud LoadBalancer with a load-balanced RestClient to look up catalogue prices from Product Service. Gateway Java routes have separate Resilience4j circuit breakers and bounded timeouts with a standard 503 fallback.

## Run locally with Docker Compose

1. Copy `.env.microservices.example` to `.env` and replace both sample values with strong random secrets. Use the same JWT secret for Identity and Order Service, and the same product-service token for Product and Order Service.
2. Start the stack from the repository root:

   ```bash
   docker compose -f docker-compose.microservices.yml up --build
   ```

3. Check the Eureka dashboard at `http://localhost:8761` and gateway health at `http://localhost:8082/actuator/health`.
4. Stop the stack with `docker compose -f docker-compose.microservices.yml down`. Add `-v` only when intentionally deleting the local MongoDB volume.

Only the gateway and local Eureka dashboard are published to loopback. MongoDB and the Java service ports remain on the private Compose network. The legacy Node API is expected on the host at port 5000 for legacy routes; set `KARVIO_LEGACY_API_URI` in the compose file if it runs elsewhere.

## Important deployment boundaries

- This Compose file is a local integration environment, not a production deployment manifest. Configure managed MongoDB, private networking, secret management, TLS, backups, monitoring and resource limits before production.
- Eureka has no authentication configured; keep its dashboard and registry private.
- Product Service is a read-only catalogue foundation. Inventory reservation and stock consistency across the legacy Node application and Java services are not implemented.
- Payment provider integration, distributed transaction/outbox processing, refresh tokens, password reset, email verification, account lockout and centralized audit are not yet complete.
- The Java services remain isolated behind explicit gateway paths. Do not redirect the production storefront or merge the draft PR until API contract, auth, CORS, rate-limit, migration, rollback and staging end-to-end checks are approved.
