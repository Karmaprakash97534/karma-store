# KARVIO API server

## Razorpay unknown-order reconciliation

Checkout persists a unique local receipt on each payment attempt before calling Razorpay. If order creation times out or returns an ambiguous provider response, KARVIO keeps the stock reservation and records `PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN` instead of telling the customer to retry with a new checkout.

Run the reconciliation command periodically from a trusted server-side scheduler or Render Cron Job:

```sh
cd server
npm run payments:reconcile-razorpay
```

The command requires `MONGODB_URI`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_MODE=test`. It queries Razorpay's Orders API by the persisted receipt and links a local attempt only when exactly one provider order matches the receipt, amount, and currency. No match is left pending for the next run. Multiple or mismatched matches are flagged for manual review; the command never releases stock or creates another provider order.

The scheduler must run with restricted access to production secrets. Review flagged attempts before any manual stock release or refund. Live-mode reconciliation is intentionally disabled until a separately reviewed live-payment implementation exists.
