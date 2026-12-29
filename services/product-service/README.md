# KARVIO Product Service (foundation)

Java 21 / Spring Boot 3.5.7 read-only catalogue microservice foundation.

## Endpoints

- `GET /actuator/health`
- `GET /api/v1/products?page=0&size=24`
- `GET /api/v1/products/suggestions?prefix=phone&limit=8`
- `GET /api/v1/products/{productId}` — returns only the ID, name, and price of an active, approved product for trusted server-side checkout pricing. Requires `X-Karvio-Service-Token` matching `PRODUCT_SERVICE_TOKEN`; missing or incorrect credentials receive 401.

Only active products with `approvalStatus=approved` and a positive price are eligible for the purchase lookup. The service uses its own MongoDB database, `karvio_catalogue`, by default. It is intentionally not connected to the existing production marketplace database and contains no seeded or fabricated products.

## Run

Requires JDK 21, Maven 3.9+, and a local MongoDB instance.

```bash
mvn test
mvn spring-boot:run
```

Set `PRODUCT_MONGODB_URI`, `SERVER_PORT`, and a strong `PRODUCT_SERVICE_TOKEN` through the environment. The token must match the value configured in Order Service. Never commit credentials.

## Scope and limitations

This is a migration slice, not a completed marketplace migration. It provides a read-only product API and a tested Trie autocomplete utility. The catalogue schema currently has no stock quantity, so the checkout lookup cannot reserve inventory or confirm stock. Authentication for internal service-to-service access, writes, inventory reservation, distributed caching, API gateway integration, event messaging, and production deployment remain separate follow-up stories. Do not route customer traffic here until contract, security, data migration, and load tests pass.
