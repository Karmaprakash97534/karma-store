# KARVIO Java catalog service

Spring Boot 3.4 / Java 21 foundation for catalog API migration. This is an isolated demo service and does not yet read or write production MongoDB or PostgreSQL.

## Run
```bash
mvn spring-boot:run
```
Default port: 8081 (override with `PORT`).

- Health: `GET /api/v1/catalog/health`
- Products: `GET /api/v1/catalog/products`
- Category filter: `GET /api/v1/catalog/products?category=Fashion`
- Validate product payload: `POST /api/v1/catalog/validate`

## Test
```bash
mvn test
```

The sample catalogue is static demonstration data. Do not use it as live inventory or route checkout traffic to this service until persistence, authentication, authorization, API contracts and integration tests are implemented.
