# KARVIO Go event worker foundation

A small JSON Lines (one JSON event per input line) worker foundation for future catalogue background jobs.

## Run

```sh
go test ./...
go run ./cmd/worker < events.jsonl
```

Supported event types: `product.created`, `product.updated`, and `product.archived`.

Each accepted line emits a JSON acknowledgement with status `validated`. Invalid lines emit a rejection object and processing continues.

## Safety and integration boundary

- This module does not connect to MongoDB, Redis, a message broker, or production APIs.
- It does not change products, stock, prices, orders, or payments.
- The current processor only validates and acknowledges events.
- Before production use, add a durable queue adapter, retry/dead-letter policy, event signature/authentication, idempotency storage, structured observability, and integration tests. Do not treat stdout acknowledgement as durable message acknowledgement.
