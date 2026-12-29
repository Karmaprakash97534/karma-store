# KARVIO Identity Service (foundation)

Java 21 / Spring Boot 3.5.7 identity microservice foundation, isolated from the live Node.js authentication flow.

## Endpoints

- `POST /api/v1/auth/register` — creates a CUSTOMER account and returns a short-lived JWT.
- `POST /api/v1/auth/login` — verifies a password hash and returns a JWT.
- `GET /actuator/health` — health check.
- Other routes require a valid Bearer JWT. JWT role claims are exposed as Spring Security `ROLE_*` authorities.

Public registration deliberately cannot choose SELLER or ADMIN. Seller promotion must be handled by a separate audited approval workflow; ADMIN assignment must never be self-service.

## Run locally

Requires JDK 21, Maven 3.9+, and MongoDB.

```bash
export KARVIO_JWT_SECRET='replace-with-a-random-secret-of-at-least-32-bytes'
export IDENTITY_MONGODB_URI='mongodb://localhost:27017/karvio_identity'
mvn test
mvn spring-boot:run
```

The default JWT secret is for local development only. Configure a unique secret through a managed secret store before deployment. Never commit production secrets or reuse the local fallback.

## Security and migration boundaries

- Passwords are stored only as BCrypt hashes (work factor 12).
- JWTs are signed with HS256 and expire after the configured TTL.
- No refresh tokens, password reset, email verification, rate limiting, account lockout, audit pipeline, or production user migration is included yet.
- This service uses a separate MongoDB database and is not wired into the API Gateway or production frontend.
- Do not cut over live login until threat modelling, abuse controls, key rotation, API contract tests, migration planning, and staging end-to-end tests pass.
