# KARVIO Payment Service

Spring Boot 3.5.7 / Java 21 foundation for isolating payment orchestration from the existing storefront and order service.

## Implemented foundation

- Spring Boot application entry point and environment-based MongoDB configuration.
- Payment lifecycle enum and MongoDB payment aggregate with guarded state transitions.
- Payment repository with order/idempotency and provider-reference lookup methods.
- INR-only payment amounts stored as integer paise; unique order/idempotency compound index.
- Razorpay HMAC-SHA256 signature verifier using constant-time byte comparison.
- Razorpay webhook endpoint at `POST /api/v1/payments/webhooks/razorpay`.
- Webhook signature verification is performed against the exact raw request body before JSON parsing.
- Minimal webhook receipts are persisted in MongoDB with a unique provider event ID index; duplicate deliveries are acknowledged without creating a second receipt.
- Unit tests cover valid signatures, tampered payloads, wrong secrets, malformed signatures, and missing inputs.

## Important processing boundary

Webhook receipt persistence is implemented, but payment state transitions and Order Service synchronization are not yet implemented. A successfully verified webhook is acknowledged as received; it is not evidence that an order has been marked paid. Event receipt storage is not a substitute for a transactional outbox or a retryable event processor.

## Planned API

- `POST /api/v1/payments` — create a provider order from a trusted server-side order total.
- `POST /api/v1/payments/verify` — verify checkout completion.
- `POST /api/v1/payments/webhooks/razorpay` — receive signed provider events (receipt persistence implemented).
- `GET /api/v1/payments/{paymentId}` — retrieve an authorized payment.
- `POST /api/v1/payments/{paymentId}/refunds` — initiate an authorized refund.

## Security and correctness gates

- Keep provider secrets out of source control; configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in the deployment secret manager.
- Enforce JWT authentication and service-to-service authorization on user-facing and internal payment operations.
- Verify webhooks using the exact raw request body and HMAC-SHA256 before parsing; compare signatures in constant time.
- Enforce unique provider payment IDs, provider event IDs, and idempotency keys in MongoDB.
- Handle duplicate and out-of-order provider events; acknowledge only after durable receipt, then process asynchronously with retries.
- Never trust browser-supplied amounts or a browser redirect as proof of payment.
- Use integer minor currency units (paise) and validate INR.
- Keep COD behavior independent and unchanged until the replacement checkout has passed regression tests.
- Do not route production traffic until sandbox tests, integration tests, security review, and staging verification pass.

## Configuration

- `PAYMENT_MONGODB_URI`
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- `ORDER_SERVICE_URL`
- `KARVIO_JWT_SECRET`

## Definition of done

- JUnit tests for signature verification and webhook validation.
- MongoDB integration tests for unique event IDs and concurrent duplicate deliveries.
- Tests proving browser-supplied amounts are ignored and order ownership is enforced.
- Sandbox tests for create, capture, failure, timeout, and refund.
- Idempotent Order Service synchronization with retry/reconciliation.
- Security review and staging verification before production rollout.

## Current status

Foundation and signed webhook receipt endpoint only. No Razorpay API calls, live credentials, real transactions, or production payment traffic are enabled by this service yet.
