# KARVIO Microservices Roadmap

## Current architecture
The deployed storefront remains React/Vite + the existing Node.js/Express API + MongoDB. The Angular admin/seller portal also uses the existing API. Java services are isolated migration components and are not yet serving production customer traffic.

## Target service boundaries
- Identity: authentication, sessions, roles and access policy.
- Catalogue: product master data, category and brand metadata.
- Inventory: SKU/variant stock ledger and reservations.
- Cart/Pricing: carts, promotions, tax and shipping quotes.
- Order: order lifecycle and seller fulfilment.
- Payment: payment intents, provider webhooks, refunds and reconciliation.
- Seller: onboarding, verification, commissions and payouts.
- Shipping: labels, carrier integrations and tracking.
- Notification: email/SMS/push with retries.
- Reviews: verified purchase feedback and moderation.
- Search/Recommendations: indexing, autocomplete and ranking.
- Analytics: operational and business read models.

## Platform foundation (this branch)
- Spring Boot 3.5.7 / Java 21 services.
- Eureka registry on port 8761.
- Spring Cloud Gateway on port 8082.
- Product catalogue service on port 8081, registered with Eureka.
- Inventory service on port 8085 with atomic SKU-level reservations, idempotency keys, release support and scheduled expiry. Reservations are embedded in the stock document so a conditional single-document MongoDB update prevents overselling without requiring a cross-document transaction.
- Gateway resolves inventory through Eureka at `/api/v1/inventory/**`.
- Gateway resolves the product service through Eureka + Spring Cloud LoadBalancer.
- Existing Node API remains the owner of orders, sellers, admin and health paths.
- CI runs isolated Maven test jobs and container builds for product, gateway, identity, order, inventory and service-discovery services.

## Safety and migration rules
- Do not direct live traffic to Java services until authentication, contract, data migration, load tests and rollback checks pass.
- Keep one authoritative owner for every business entity. Existing Node checkout remains stock authority until Inventory Service migration is fully designed and verified.
- Inventory Service currently owns only its isolated `karvio_inventory` database; do not dual-write stock across independent databases.
- Inventory reservation expiry is a compensating release, not a payment/order confirmation. Keep the legacy Node checkout as stock authority until migration and reconciliation are verified.
- Use idempotency keys, outbox/inbox and compensating workflows for distributed order/payment operations.
- Keep credentials in deployment secrets, never in Git or browser bundles.
- Registry dashboard and actuator endpoints must not be publicly exposed without access controls.
- Paid cloud resources require budget approval and account configuration; code changes do not provision infrastructure.
