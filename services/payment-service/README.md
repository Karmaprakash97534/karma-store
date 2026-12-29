# KARVIO Payment Service

Spring Boot 3.5.7 / Java 21 service that isolates payment orchestration from the storefront and Order Service.

## Implemented foundations

- MongoDB payment aggregate with INR amounts stored as integer paise, guarded lifecycle transitions, and a unique order/idempotency-key index.
- Razorpay order initiation using a trusted server-side Order Service quote; browser-supplied totals are not trusted.
- Durable single-winner payment-attempt claim to prevent concurrent duplicate provider-order creation.
- Razorpay checkout signature verification using HMAC-SHA256 and constant-time comparison. A verified checkout callback moves the payment to AUTHORIZED; it does not independently prove capture.
- Webhook endpoint verifies the exact raw request body, persists verified payloads, and deduplicates provider event IDs.
- Scheduled webhook processor handles payment.captured and payment.failed events, validates provider order/payment IDs, amount in paise, and currency.
- Atomic conditional MongoDB state transitions prevent stale updates from downgrading CAPTURED payments. A later verified capture may supersede FAILED.
- Webhook processing lifecycle: RECEIVED, PROCESSING, PROCESSED, RETRYABLE_FAILURE, and DEAD_LETTER.
- Atomic event claims with leases, unique claim-token fencing, stale-claim recovery, bounded retries, exponential backoff, and dead-letter handling.
- Authenticated Order Service status synchronization after verified capture/failure. If Order Service is unavailable, webhook processing is retried; callbacks are designed to be idempotent.
- JWT resource-server authentication using the Identity Service issuer and shared HS256 signing secret.

## Configuration

- `PAYMENT_MONGODB_URI`
- `KARVIO_JWT_SECRET` — must match the Identity and Order Service signing secret.
- `ORDER_SERVICE_URL` — defaults to `http://localhost:8084`.
- `ORDER_PAYMENT_SERVICE_TOKEN` — same high-entropy service-to-service token must be configured in Payment Service and Order Service; never expose it to browser clients.
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` — use TEST credentials for sandbox validation.

## Validation and rollout gates

- Run `mvn --batch-mode --no-transfer-progress clean verify` from this directory with JDK 21 and Maven.
- Current CI includes unit tests. Payment Service unit-test CI passed on commit `d4c4918`; the wider KARVIO CI run was still finishing at the last recorded check.
- MongoDB repository concurrency/integration tests for payment webhook claims and state transitions are still required.
- Razorpay sandbox end-to-end validation, provider reconciliation, refunds, production observability/alerting, deployment secrets, and storefront checkout cutover remain outstanding.
- Existing storefront checkout and COD remain unchanged. Do not route production checkout to this service until all rollout gates pass.
- No live credentials, production payment routing, or production transaction has been enabled.

## Run

Requires JDK 21, Maven 3.9+, and MongoDB. Run `mvn clean verify` from this directory.
