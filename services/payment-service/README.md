# KARVIO Payment Service

Spring Boot 3.5.7 / Java 21 service for isolating payment orchestration from the storefront and Order Service.

## Implemented

- MongoDB payment aggregate, INR amounts in integer paise, guarded payment state transitions, and order/idempotency uniqueness.
- Razorpay HMAC-SHA256 signature verification with constant-time comparison.
- Authenticated Razorpay order initiation using the trusted Order Service total, with a durable single-winner claim for each payment attempt.
- Authenticated checkout signature verification against the persisted Razorpay order ID. This authenticates the callback and marks payment AUTHORIZED; it does not independently prove capture.
- Signed webhook endpoint that validates the exact raw request body, persists the verified raw payload, and deduplicates provider event IDs.
- Webhook receipt lifecycle: RECEIVED, PROCESSING, PROCESSED, RETRYABLE_FAILURE, and DEAD_LETTER.
- Atomic MongoDB claim with a two-minute lease, stale-claim recovery, and an eight-attempt dead-letter bound.
- Lease fencing: every atomic claim receives a unique token; completion, retry, and dead-letter updates require the current token, so an expired worker cannot overwrite a reclaimed event.
- JWT resource-server authentication using the Identity Service issuer and shared HS256 secret.
- Trusted order quote endpoint: GET /api/v1/payments/orders/{orderId}/quote. Payment amounts come from the server-side Order Service response, not the browser.

## Configuration

- PAYMENT_MONGODB_URI
- KARVIO_JWT_SECRET — must match the Identity and Order Service signing secret.
- ORDER_SERVICE_URL — defaults to http://localhost:8084.
- RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET — use TEST credentials for sandbox validation.

## Security and rollout boundaries

- User-facing payment endpoints require a valid Identity Service JWT.
- The webhook route is exempt from JWT only because it verifies provider HMAC over the exact raw request body.
- COD remains independent and unchanged.
- No production payment routing, live credentials, or production transaction has been enabled.
- Event parsing and payment-state application, provider reconciliation, Order Service payment-status synchronization, refunds, and end-to-end sandbox validation remain outstanding. Do not route production checkout to this service until those gates pass.

## Run

Requires JDK 21, Maven 3.9+, and MongoDB. Run mvn clean verify from this directory.
