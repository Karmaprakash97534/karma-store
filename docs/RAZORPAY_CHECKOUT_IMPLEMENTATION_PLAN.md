# KARVIO Razorpay checkout implementation plan

## Current boundary

The repository has Razorpay test-mode credential validation, server-side provider-order client utilities, checkout/webhook signature helpers, a persisted `PaymentAttempt` model, payment-state utilities, and webhook integration tests.

The customer checkout currently submits COD orders to `POST /api/v1/orders`. There is not yet a customer-facing online-payment initiation route or a Razorpay Checkout UI. Do not advertise online payments as available.

## Implementation sequence

### 1. Server-side payment initiation

Add a dedicated route, for example `POST /api/v1/payments/razorpay/orders`.

- Validate customer details and cart structure using the same strict rules as COD checkout.
- Load active products and current prices from MongoDB; never accept a total or unit price from the browser.
- Calculate subtotal and shipping using one shared pricing function used by COD and Razorpay checkout.
- Require a valid idempotency key and return the existing attempt for safe retries.
- Reserve inventory and create the local pending order plus payment attempt in a MongoDB transaction.
- Call Razorpay Orders API with server-calculated amount in paise and INR.
- Persist the provider order ID. If the provider call fails, release reserved inventory and mark the local attempt/order terminal in a transaction.
- Return only the public test key ID, provider order ID, amount, currency, local order reference and attempt expiry. Never return the key secret.

### 2. Checkout verification endpoint

Add a server endpoint to verify the Razorpay Checkout callback.

- Require local payment-attempt ID, provider order ID, payment ID and signature.
- Load the attempt by its local ID and compare provider order ID and amount with persisted values.
- Verify HMAC signature using the server-only test key secret and constant-time comparison.
- Do not mark an order paid from the browser callback alone. The signed callback can record verification/authorization, while the webhook remains the authoritative captured-payment confirmation.
- Make repeated verification requests idempotent and reject mismatched or expired attempts.

### 3. Customer UI

- Add a payment-method choice for COD and Razorpay.
- Load Razorpay Checkout script only when online payment is selected and the server has created an attempt.
- Use the server response for key ID, amount, currency and provider order ID.
- Show clear pending, failed, cancelled and confirmed states.
- Prevent duplicate submissions while an attempt is in progress.
- Do not clear the cart until the server confirms the final order state.

### 4. Webhook and reconciliation

- Keep raw-body signature verification mounted before JSON middleware.
- Preserve event idempotency and amount/currency checks.
- Confirm paid orders only from a valid captured webhook.
- Handle late captures, cancelled orders, failed attempts and stock release without double-restocking.
- Add an admin reconciliation queue for unexpected captures and refunds; do not silently mark them fulfilled.

## Acceptance criteria

- Browser-supplied prices, totals, shipping fees and currency cannot affect the payable amount.
- A repeated idempotency key does not create duplicate local orders or provider orders.
- Concurrent checkout cannot oversell stock.
- Provider API timeout/failure releases any reserved stock exactly once.
- Invalid signatures, wrong provider order IDs, amount mismatches and currency mismatches are rejected.
- Duplicate and out-of-order webhooks do not duplicate transitions or inventory changes.
- Only a valid captured webhook can move a normal pending order to PAID/Confirmed.
- A late capture after cancellation/expiry enters reconciliation and is not fulfilled.
- COD checkout regression tests continue to pass.
- End-to-end tests pass with Razorpay test credentials before enabling the option in production.
- Live mode remains disabled until merchant onboarding, refunds, monitoring and operational support are ready.

## Required configuration

Use backend-only test credentials:

```dotenv
RAZORPAY_MODE=test
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
```

Never place secrets in Vite variables, browser bundles, logs, Git history or client responses.
