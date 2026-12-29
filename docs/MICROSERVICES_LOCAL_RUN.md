# KARVIO microservices local development

This Compose topology is for local development only. The live Vercel storefront and existing Render API remain unchanged.

## Prerequisites
- Docker Desktop with Compose v2
- Java 21 and Maven 3.9+ for running tests outside containers
- Existing Node/Express API on host port 5000 only if testing legacy seller/admin routes through the gateway

## Required local secrets
Set two different high-entropy values in PowerShell. Do not commit them or paste them into GitHub:

    $env:KARVIO_JWT_SECRET = [Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
    $env:PRODUCT_SERVICE_TOKEN = [Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
    docker compose -f compose.microservices.yml up --build

For repeatable local development, use an ignored .env file. Use a secret manager for shared or production environments.

## Local endpoints
- Gateway: http://localhost:8082
- Eureka dashboard: http://localhost:8761 (development only; do not expose publicly)
- Gateway health: http://localhost:8082/actuator/health
- Product Service health: internal port 8081
- Identity Service health: internal port 8083
- Order Service health: internal port 8084
- MongoDB: localhost:27018 (development only)

## Smoke tests
    Invoke-RestMethod http://localhost:8082/actuator/health
    Invoke-RestMethod http://localhost:8761/actuator/health
    Invoke-RestMethod 'http://localhost:8082/api/v1/products?page=0&size=10'

The product catalogue database starts empty. The legacy MongoDB database is intentionally not copied or shared. Do not test live checkout through this gateway until Identity and Order APIs, payment lifecycle, inventory ownership, authorization, contract tests, and rollback plan are complete.

## Important limitations
- Identity Service is a foundation; user registration/login endpoints and complete JWT issuance, rotation and revocation still need implementation and security tests.
- Order Service must not accept production traffic until JWT validation, ownership checks, idempotency, payment reconciliation and inventory reservation flows pass.
- Local MongoDB is a single development instance with separate logical databases, not production high availability.
- This file does not create cloud resources or deploy to Vercel, Render or Kubernetes.
