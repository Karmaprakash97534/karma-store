# KARVIO Payment Service

Spring Boot 3.5.7 / Java 21 service that isolates payment orchestration from the storefront and Order Service.

## Implemented foundations

- MongoDB payment aggregate with INR amounts stored as integer paise, guarded lifecycle transitions, and a unique order/idempotency-key index.
- Razorpay order initiation using a trusted server-side Order Service quote; browser-supplied totals are not trusted.
- Durable single-winner payment-attempt claim to prevent concurrent duplicate provider-order creation.
- Razorpay checkout signature verification using HMAC-SHA256 and constant-time comparison. A verified checkout callback moves the payment to AUTHORIZED; it does not independently prove capture.
- Webhook endpoint verifies the exact raw request body, persists verified payloads, and deduplicates provider event IDs.
- Scheduled webhook processor handles payment.captured and payment.failed events, validating provider order/payment IDs, amount in paise, and currency.
- Atomic conditional MongoDB state transitions prevent stale updates from downgrading CAPTURED payments. A later verified capture may supersede FAILED.
- Webhook processing lifecycle: RECEIVED, PROCESSING, PROCESSED, RETRYABLE_FAILURE, and DEAD_LETTER.
- Atomic event claims with leases, unique claim-token fencing, stale-claim recovery, bounded retries, exponential backoff, and dead-letter handling.
- Authenticated Order Service status synchronization after verified capture/failure. If Order Service is unavailable, webhook processing is retried; callbacks are designed to be idempotent.
- JWT resource-server authentication using the Identity Service issuer and shared HS256 signing secret.
- Refund intent domain foundation: integer-paise INR amounts, per-payment idempotency key, guarded REQUESTED/PROCESSING/RECONCILIATION_REQUIRED/SUCCEEDED/FAILED lifecycle, and immutable provider refund reference.

## Refund safety boundary

The refund domain, MongoDB refund persistence, cumulative accounting reservations, and fenced worker-claim foundation are implemented on the stacked refund branches. They are not exposed through a customer-facing API and do not call Razorpay. Refund execution still requires the provider adapter, authenticated authorization, provider webhook/reconciliation handling, and Order Service synchronization. Never treat a REQUESTED or PROCESSING refund as completed.

## Configuration

- `PAYMENT_MONGODB_URI`
- `KARVIO_JWT_SECRET` — must match the Identity and Order Service signing secret.
- `ORDER_SERVICE_URL` — defaults to `http://localhost:8084`.
- `ORDER_PAYMENT_SERVICE_TOKEN` — same high-entropy service-to-service token must be configured in Payment Service and Order Service; never expose it to browser clients.
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` — use TEST credentials for sandbox validation.

## Validation and rollout gates

- Run `mvn --batch-mode --no-transfer-progress clean verify` from this directory with JDK 21 and Maven.
- Payment Service CI run #66 passed on commit `dd6ac8b`, including unit and Docker-backed MongoDB integration tests.
- KARVIO CI run #802 passed, including React storefront, Angular admin, backend/MongoDB validation, and Java service checks.
- Refund domain tests are included in the current refund-foundation branch and must pass its own CI before review.
- Razorpay sandbox end-to-end validation, provider reconciliation, full refund execution, production observability/alerting, deployment secrets, and storefront checkout cutover remain outstanding.
- Existing storefront checkout and COD remain unchanged. Do not route production checkout to this service until all rollout gates pass.
- No live credentials, production payment routing, or production transaction has been enabled.

## Run

Requires JDK 21, Maven 3.9+, and MongoDB. Run `mvn clean verify` from this directory.


### Refund accounting foundation

The refund-accounting repository adds atomic MongoDB reservations against each captured payment:
- `refundedAmountPaise` tracks confirmed refunds and `pendingRefundAmountPaise` tracks in-flight reservations.
- `reserveRefund` checks the combined committed and pending total against the captured payment amount in the same conditional MongoDB update, and permanently records the refund operation ID.
- `releaseRefundReservation` releases a reservation only when the pending balance is sufficient; its operation ID remains consumed.
- `completeRefundReservation` atomically moves a reservation from pending to completed refund accounting; its operation ID remains consumed.
- A completed or released refund ID cannot be reserved again, preventing accidental reuse after terminal accounting.
- Docker-backed integration tests cover concurrent reservations, completion/release races, cross-refund isolation, and rejection of ID reuse after completion or release.

This is an internal persistence foundation only. It is not yet connected to a refund API or Razorpay refund execution. Ambiguous provider outcomes must retain their reservation until reconciliation; only a definite provider failure may safely release it.


Refund worker claims are an execution-safety foundation only. No scheduled provider worker or Razorpay refund API call is enabled by this change. A reclaimed provider request must use the stable refund operation ID as the provider idempotency key and reconcile ambiguous outcomes before any repeat call.


### Refund provider port contract

- `RefundProvider` defines the provider boundary for create-or-replay and fetch operations; no controller or scheduled worker invokes it yet.
- `RefundProviderRequest` is immutable and derives a deterministic, URL-safe provider idempotency key from the permanent KARVIO refund operation ID.
- The same refund operation must reuse the exact same amount, provider payment ID, currency, and idempotency key on every retry. A different logical refund requires a different operation ID.
- `RefundProviderResult` keeps provider status separate from KARVIO refund status; `PENDING` must never be treated as a completed refund.
- Razorpay documents `X-Refund-Idempotency` for safe refund retries. The concrete HTTP adapter now implements the port using Spring `RestClient`, sends the exact integer-paise amount and currency, and supports lookup by provider refund ID.
- The adapter bean is disabled by default. Enable it only in a controlled sandbox environment with `RAZORPAY_REFUNDS_ENABLED=true`, `RAZORPAY_KEY_ID`, and `RAZORPAY_KEY_SECRET`. Keep credentials in the deployment secret manager; never commit them or expose them to browser clients.
- The adapter validates the provider payment ID, refund ID, amount, currency, and normalized status. An empty, mismatched, unsupported, or failed provider response raises an exception; an ambiguous timeout is not evidence of failure and must be reconciled using the same persisted refund operation and idempotency key.
- No refund controller or scheduled provider worker invokes this adapter yet. Provider webhook mapping, durable reconciliation orchestration, Payment accounting completion, Order Service synchronization, and Razorpay sandbox end-to-end verification remain outstanding.


### Pending refund reconciliation scheduling

- A provider result of PENDING is represented internally as RECONCILIATION_REQUIRED, not FAILED.
- The refund stores nextAttemptAt; atomic claim selection ignores it until the due time, then grants a fresh fenced lease.
- The provider refund ID is retained and required before scheduling reconciliation, so the next worker can fetch the known provider refund rather than create a new one.
- Scheduling clears the active lease and is fenced by the current claim token; a stale worker cannot reschedule a refund after another worker has reclaimed it.
- This is a persistence/claim foundation only. No scheduler, provider call, payment accounting completion, or Order Service update is enabled by this change.
