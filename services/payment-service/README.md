# KARVIO Payment Service — Foundation

Java 21 / Spring Boot 3.5.7 service boundary for marketplace payment orchestration.

> Status: architecture and build foundation only. No payment endpoint is live, no Razorpay API call is implemented, and no production traffic is routed here.

## Responsibility

- Create provider payment orders from a trusted Order Service amount (never trust a browser-supplied total).
- Verify checkout signatures using constant-time HMAC comparison.
- Verify webhook signatures against the exact raw request body before parsing.
- Persist provider event IDs with a unique index for webhook idempotency.
- Maintain explicit payment states and reject invalid transitions.
- Publish payment outcomes to Order Service through an authenticated, retry-safe internal contract.
- Record refund requests and provider refund references; never mark a refund complete before provider confirmation.

## Proposed API contract

- `POST /api/v1/payments` — authenticated customer requests payment for an existing order; amount and currency are loaded from Order Service.
- `POST /api/v1/payments/verify` — verify provider order/payment/signature tuple and bind it to the expected KARVIO order.
- `POST /api/v1/payments/webhooks/razorpay` — provider webhook; raw-body signature verification required before JSON parsing.
- `GET /api/v1/payments/{paymentId}` — owner/admin-authorized payment status.
- `POST /api/v1/payments/{paymentId}/refunds` — admin-authorized refund initiation with idempotency key.

## Security and correctness gates

1. Store Razorpay key ID, key secret, and webhook secret only in deployment secrets. Never commit credentials or expose the key secret to browser code.
2. Use HTTPS, JWT authentication for customer endpoints, and service-to-service authentication for Order Service callbacks.
3. Verify webhook HMAC-SHA256 using the exact raw bytes and constant-time comparison.
4. Enforce unique indexes for provider payment ID, provider event ID, and idempotency scope.
5. Treat webhooks as at-least-once and potentially out of order. Persist event receipt and state transition atomically; duplicate event IDs must not repeat side effects.
6. Reconcile payment state with the provider for ambiguous timeouts. A browser success redirect is not proof of payment.
7. Use integer minor units (paise) and INR currency validation. Never use floating-point values for money.
8. Keep COD as a separate existing checkout path; do not route COD orders through this service.
9. Do not enable live keys or production routing until automated tests, staging webhook delivery, reconciliation, rollback, and security review pass.

## Configuration planned

- `PAYMENT_MONGODB_URI`
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- `ORDER_SERVICE_URL`
- `KARVIO_JWT_SECRET` (same trust configuration as Identity Service, if shared-secret JWT validation is retained)

Use environment variables or a secrets manager. Do not add real values to source control.

## Local build

Requires JDK 21 and Maven 3.9+.

```bash
mvn test
mvn spring-boot:run
```

## Definition of done

- Unit tests for signature valid/invalid/malformed cases and constant-time comparison wrapper.
- Integration tests for duplicate/out-of-order webhook delivery and concurrent event handling.
- Tests proving browser-supplied amount is ignored and order ownership is enforced.
- Provider sandbox test for create, capture, failure, timeout, and refund.
- Order Service synchronization is idempotent and observable.
- Security review and staging deployment completed before any production cutover.
