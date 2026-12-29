# ADR-0001: Inventory source of truth and safe microservice migration

- **Status:** Accepted for the current migration phase
- **Date:** 2026-12-29
- **Decision owners:** KARVIO engineering

## Context

KARVIO currently has two distinct commerce paths:

1. The existing Node.js marketplace uses the `Product` MongoDB model, which owns a `stock` quantity. Checkout reads product/seller/size data and decrements stock with a conditional update (`stock >= requested quantity`) inside the same MongoDB transaction that creates the order. Cancellation updates the order and restores stock in a transaction.
2. The new Spring Boot Product Service is a read-only migration foundation. It uses a separate MongoDB database (`karvio_catalogue` by default), its current product document has no stock field, and it is not connected to the production marketplace database. The Spring Boot Order Service also has a separate database by default.

The Node.js checkout already provides transactional inventory protection. Moving stock writes into the current Spring services without a deliberate data ownership and migration plan would create two inventory authorities or require unsafe cross-database dual writes.

## Decision

**Keep the existing Node.js Product model and its MongoDB transaction as the production inventory source of truth during this migration phase.**

- Do not decrement, reserve, or restore stock from the Spring Boot Order Service yet.
- Do not add a second independently mutable stock counter to the isolated Spring Product Service.
- Keep the Spring Product Service limited to trusted read-only catalogue pricing until a single inventory owner and data migration are agreed.
- Preserve the existing live checkout and cancellation transaction behavior.

## Required target design before inventory cutover

The inventory migration must use one authoritative inventory database and an explicit reservation lifecycle:

1. **Reserve:** atomically validate active product, variant/size and available quantity; create an idempotent reservation with an expiry; reject overselling.
2. **Order linkage:** persist the reservation ID and idempotency key on the order. Order creation must be safe to retry.
3. **Confirm:** confirm the reservation only after the relevant order/payment transition is committed.
4. **Release:** release an unconfirmed reservation on checkout failure, payment failure, cancellation, or expiry. Release must be idempotent.
5. **Outbox/reconciliation:** publish state changes through a transactional outbox or equivalent durable mechanism; add a reconciliation job for orphaned reservations and orders.
6. **Migration:** backfill stock from the current production Product collection, validate counts and variants, run shadow comparisons, and define a rollback window before traffic cutover.

If Order Service and Inventory Service use separate databases, use a saga with idempotent commands and compensating actions; do not claim a distributed MongoDB transaction across those databases.

## Acceptance criteria

- Exactly one service/database is authoritative for each SKU/variant stock balance.
- Concurrent checkout tests prove that available stock never becomes negative.
- Repeated reserve/confirm/release calls do not double-decrement or double-restore stock.
- Expired reservations are released safely and observably.
- Order/payment failure paths have tested compensation behavior.
- Production and shadow stock totals reconcile before cutover.
- Rollback restores the prior checkout path without losing reservations or orders.

## Consequences

- The existing Node.js checkout remains the safe production path while Spring migration proceeds.
- Spring microservices can continue evolving without introducing a second stock ledger.
- Inventory cutover is intentionally blocked until the target ownership, reservation protocol, data migration, and end-to-end tests are complete.
