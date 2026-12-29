# KARVIO Product Service (foundation)

Java 21 / Spring Boot 3.5.7 read-only catalogue microservice foundation.

## Endpoints

- `GET /actuator/health`
- `GET /api/v1/products?page=0&size=24`
- `GET /api/v1/products/suggestions?prefix=phone&limit=8`

Only active products with `approvalStatus=approved` are returned. The service uses its own MongoDB database, `karvio_catalogue`, by default. It is intentionally not connected to the existing production marketplace database and contains no seeded or fabricated products.

## Run

Requires JDK 21, Maven 3.9+, and a local MongoDB instance.

```bash
mvn test
mvn spring-boot:run
```

Set `PRODUCT_MONGODB_URI` and `SERVER_PORT` through the environment. Never commit credentials.

## Scope and limitations

This is the first migration slice, not a completed marketplace migration. It provides a read-only product API and a tested Trie autocomplete utility. Authentication, writes, inventory reservation, distributed caching, API gateway integration, event messaging, and production deployment are separate follow-up stories. Do not route customer traffic here until contract, security, data migration, and load tests pass.
