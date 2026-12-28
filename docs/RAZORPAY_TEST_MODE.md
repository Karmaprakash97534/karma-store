# Razorpay test-mode integration

KARVIO's Razorpay integration is being delivered incrementally. The repository now contains the server-side security/configuration foundation, Razorpay order client, persisted payment-attempt model, monotonic payment-state transitions, and signed/idempotent webhook handling.

**Important:** the customer-facing end-to-end checkout is still in progress. Do not treat the presence of these backend foundations as proof that customers can complete online payments. Keep live mode disabled until the complete checkout, reconciliation, stock handling, and sandbox test suite have been verified.

## Current delivery status

- [x] Server-side Razorpay security helpers and test-key guard.
- [x] Server-side Razorpay order-client foundation.
- [x] Persisted payment-attempt model.
- [x] Monotonic payment-state transition foundation.
- [x] Signed raw-body webhook receiver with idempotent processing foundation.
- [ ] Customer checkout creates a provider order from a server-calculated amount.
- [ ] Frontend offers Razorpay and COD with clear loading, failure, and retry states.
- [ ] Checkout callback verification also confirms provider payment status, amount, and currency.
- [ ] Stock reservation/release and payment-capture race handling are verified end to end.
- [ ] MongoDB integration and browser-level sandbox tests pass for success, failure, retries, duplicate/out-of-order webhooks, tampering, amount/currency mismatch, and COD regression.

Track implementation in [GitHub issue #108](https://github.com/Karmaprakash97534/karma-store/issues/108).

## Test credentials

1. Sign in to the Razorpay Dashboard and switch to **Test Mode**.
2. Generate a Test API Key ID and Key Secret under Account & Settings → API Keys.
3. Store them only in the backend environment (local `server/.env` or the backend hosting service environment), never in React/Vite variables or source control.
4. Configure the webhook endpoint in Razorpay Test Mode and use a dedicated webhook secret.

Expected backend environment variable names:

```dotenv
RAZORPAY_MODE=test
RAZORPAY_KEY_ID=rzp_test_replace_me
RAZORPAY_KEY_SECRET=replace_with_test_key_secret
RAZORPAY_WEBHOOK_SECRET=replace_with_a_dedicated_test_webhook_secret
```

Use real test credentials only in the backend's private environment settings. The values above are placeholders. Never paste secrets into chat, commit them, expose them through `VITE_*` variables, or include them in logs. Do not configure live credentials while the integration is under test.

## Required checkout security rules

- Calculate product prices, seller identity, commission, shipping, discounts, and payable total on the server from trusted database records and validated promotion rules.
- Never trust a client-supplied amount, product price, seller ID, commission, or payment status.
- Create the provider order on the server and persist the association between the local order and payment attempt.
- Make checkout creation idempotent so a retry cannot create duplicate customer orders or duplicate stock reservations.
- Verify the Checkout signature on the server using the expected provider order ID, payment ID, and Key Secret.
- Confirm payment status, amount, and currency with Razorpay before considering a payment captured. A browser callback alone must never mark an order paid.
- Verify webhooks against the exact raw HTTP request body and the dedicated webhook secret. Process duplicate and out-of-order deliveries safely.
- Reserve stock atomically and release it at most once for failed/expired attempts. Define and test a safe recovery path for a payment captured after stock can no longer be fulfilled.
- Fulfil/ship only after trusted server-side payment confirmation.
- Keep COD as a separate supported payment method and preserve its existing checkout behavior.
- Never commit API keys, webhook secrets, customer data, or payment payloads.

## Sandbox verification checklist

- Successful test payment results in one correctly paid local order.
- Failed, cancelled, and abandoned attempts do not leave stock incorrectly reserved.
- Retrying the same idempotency key does not create duplicate orders or attempts.
- Invalid/tampered checkout signatures are rejected.
- Invalid webhook signatures are rejected.
- Duplicate and out-of-order webhook deliveries do not duplicate transitions or fulfilment.
- Amount and currency mismatches are rejected and surfaced for reconciliation.
- Concurrent checkout attempts cannot oversell inventory.
- Payment-capture/stock-conflict race has an explicit, tested recovery/refund path.
- COD checkout and its stock behavior continue to pass regression tests.
- Required CI checks pass before merging.

## Production readiness gate

Razorpay live mode must remain disabled until the end-to-end checkout is implemented, sandbox scenarios above pass, webhook delivery and reconciliation are monitored, production credentials are securely configured on the backend, and the business account is approved for live payments.
