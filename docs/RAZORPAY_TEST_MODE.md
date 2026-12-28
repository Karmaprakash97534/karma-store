# Razorpay test-mode integration

KARVIO is implementing Razorpay in stages. This first stage adds server-side HMAC verification primitives and a strict test-key configuration guard. It does **not** yet create Razorpay Orders, collect payments, or mark customer orders paid.

## Test credentials
1. Sign in to the Razorpay Dashboard and switch to **Test Mode**.
2. Generate a Test API Key ID and Key Secret under Account & Settings → API Keys.
3. Store them only in the backend environment (local `server/.env` or the Render service environment), never in React/Vite variables or source control.

Add these backend environment values:
```dotenv
RAZORPAY_MODE=test
RAZORPAY_KEY_ID=rzp_test_replace_me
RAZORPAY_KEY_SECRET=replace_with_test_key_secret
RAZORPAY_WEBHOOK_SECRET=replace_with_a_dedicated_test_webhook_secret
```
The current stage accepts only a key ID beginning with `rzp_test_`. Do not configure live credentials.

## Security rules for the full checkout flow
- Create a Razorpay Order on the server for every online payment; do not trust an amount supplied by the browser.
- Store the local order/payment-attempt association server-side.
- Verify the Checkout signature on the server using the Razorpay order ID, payment ID and Key Secret.
- Verify webhooks against the exact raw HTTP request body and the dedicated webhook secret.
- Make webhook processing idempotent and never mark an order paid from a browser callback alone.
- Fulfil/ship only after server-side verification confirms the payment is captured/paid.
- Keep COD as a separate supported payment method.
- Never commit API keys, webhook secrets, customer data or payment payloads.

## Test-mode verification checklist
- Successful test payment.
- Failed and cancelled test payment.
- Invalid/tampered checkout signature rejected.
- Invalid webhook signature rejected.
- Duplicate webhook delivery does not duplicate order/payment transitions.
- Amount mismatch and currency mismatch rejected.
- Stock remains correct for failed/abandoned payments.
- COD checkout continues to work.

## Current implementation boundary
This stage contains reusable signature verification and test-key validation utilities with unit tests. The next stage must implement server-created Razorpay Orders, persisted payment attempts, webhook handling and the customer Checkout UI before any payment can be accepted. Live mode remains disabled until end-to-end testing and business onboarding are complete.
