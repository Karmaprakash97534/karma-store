# KARVIO Payment Service

Spring Boot 3.5.7 / Java 21 service foundation for isolating payment orchestration from the existing storefront and Order Service.

## Implemented

- MongoDB payment aggregate, INR amounts in integer paise, guarded payment state transitions, and order/idempotency uniqueness.
- Razorpay HMAC-SHA256 signature verifier with constant-time comparison.
- Signed Razorpay webhook receipt endpoint with durable unique event-ID deduplication.
- JWT resource-server authentication using the same issuer and HS256 secret as Identity and Order Services.
- Trusted order quote endpoint: `GET /api/v1/payments/orders/{orderId}/quote`.
- The quote endpoint forwards the caller's signed JWT to Order Service `GET /api/v1/orders/{orderId}`; Order Service enforces order ownership. The amount is read from the server-side order document, converted exactly to paise, and never accepted from the browser.
- Unit tests for signature verification, payment lifecycle rules, and trusted amount conversion.

## Configuration

- `PAYMENT_MONGODB_URI`
- `KARVIO_JWT_SECRET` — must exactly match Identity and Order Service configuration.
- `ORDER_SERVICE_URL` — defaults to `http://localhost:8084`.
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.

## Security boundaries

- User-facing payment endpoints require a valid Identity Service JWT.
- The Razorpay webhook route is exempt from JWT only because it verifies the provider HMAC over the exact raw request body.
- Order ownership is checked by Order Service using the forwarded caller JWT.
- Browser-provided totals are not accepted.
- COD remains independent and unchanged.

## Not implemented yet

No Razorpay order-creation API call, checkout verification endpoint, payment status processing from webhooks, Order Service payment-state synchronization, refunds, or production routing is implemented. The quote endpoint is not a payment transaction and does not charge a customer. Do not configure production checkout to use this service until sandbox and end-to-end tests pass.

## Run

Requires JDK 21, Maven 3.9+, and MongoDB. Run `mvn clean verify` from this directory.
