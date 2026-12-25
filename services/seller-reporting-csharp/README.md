# KARVIO seller reporting (.NET 8)

A reporting-only service that accepts a bounded batch of seller transaction rows and returns a summary or CSV.

## Run

```bash
dotnet run --project services/seller-reporting-csharp
```

Health: `GET /health`

- `POST /api/v1/seller-reports/summary`
- `POST /api/v1/seller-reports/csv`

Example request:

```json
[
  {
    "sellerId": "seller-demo",
    "transactionId": "txn-001",
    "type": "sale",
    "amount": 1500,
    "currency": "INR",
    "occurredAt": "2026-12-25T10:00:00Z"
  },
  {
    "sellerId": "seller-demo",
    "transactionId": "txn-002",
    "type": "fee",
    "amount": 50,
    "currency": "INR",
    "occurredAt": "2026-12-25T10:00:00Z"
  }
]
```

The summary calculates sales minus refunds minus fees. Each request is limited to 5,000 rows, one seller and one currency. Amounts must be positive and types must be `sale`, `refund`, or `fee`.

## Safety boundary

This is a calculation utility, not a source of financial truth. It has no database, payment, payout, tax, authentication, or seller-balance integration. Only connect it to authorized, reconciled transaction data after adding authentication, authorization, audit logging, idempotency and reconciliation controls. Do not expose it publicly with financial data until those controls are implemented.
