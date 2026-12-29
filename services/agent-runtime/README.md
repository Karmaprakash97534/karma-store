# KARVIO Agent Runtime

A private Python service used by KARVIO's server-side API. The runtime does not connect directly to MongoDB.

## Local setup

Requirements: Python 3.11+ and a running KARVIO Express API.

```bash
cd services/agent-runtime
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
uvicorn agent_runtime.app:app --host 127.0.0.1 --port 8000 --reload
```

Set `KARVIO_API_BASE_URL` to the Express API origin. The local mock model provider is the default. Set `AGENT_PROVIDER=ollama` only when a local Ollama server and configured model are available.

For local end-to-end proxy testing, configure the same strong random `AGENT_SERVICE_TOKEN` in the agent runtime and `server/.env`. Set `AGENT_RUNTIME_URL=http://127.0.0.1:8000` and explicitly set `AI_SHOPPING_ENABLED=true` in the Express environment. The feature flag is disabled by default.

## Endpoints

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/health/live` | Public | Process liveness |
| GET | `/health/ready` | Public | Runtime configuration readiness |
| POST | `/internal/v1/shopping/search` | Service token | Read-only search of public approved catalogue products |\n| POST | `/internal/v1/shopping/recommend` | Service token | Catalogue-grounded summary plus matching product records |
| POST | `/internal/v1/generate` | Service token | Provider connectivity/test endpoint; not a production customer-facing chat contract |
| POST | `/internal/v1/support/answer` | Service token | Policy-safe support guidance for order navigation, returns, shipping, payments and account access |

The Express public-facing proxies are `POST /api/v1/ai/shopping/search` and `POST /api/v1/ai/shopping/recommend`. The recommendation response uses the model only to rank existing catalogue product IDs. Returned IDs are validated against the retrieved result set; invalid model output falls back to catalogue order. The summary, product names, prices and stock are rendered from catalogue records, never from model-invented facts. It validates inputs, checks the feature flag, applies an in-process per-IP request limit, and forwards requests using the server-side service token.

## Example request

```bash
curl -X POST http://127.0.0.1:8000/internal/v1/shopping/search \
  -H "Authorization: Bearer $AGENT_SERVICE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"query":"blue shirt","limit":8}'
```

The support endpoint is an initial deterministic support assistant, not an autonomous order-management agent. It never looks up private orders, invents delivery/return/refund policy, or performs account/payment actions. Payment disputes and return/refund questions are marked for human escalation. Customer-specific order access must be added later through an authenticated, ownership-scoped commerce API tool; do not pass customer IDs from model output or request bodies.

The shopping endpoints return an allowlisted set of public product fields. The recommendation endpoint can use the configured model provider to reorder only known product IDs; invalid output safely falls back to catalogue order. It does not access orders, seller-private records, payments, refunds or inventory write operations.

## Tests

```bash
python -m pytest
```

The Node integration suite is run from the repository root with `npm test --workspace server`.

## Production requirements before enabling

- Use private networking or equivalent network policy between Express and the runtime.
- Store the same strong service credential in the two services' secret stores; rotate it using a coordinated rollout.
- Add distributed/edge rate limiting. The in-process limiter is only defence-in-depth for a single process.
- Configure HTTPS, provider privacy policy, monitoring, alerts and budget limits.
- Keep the feature flag disabled until deployment and end-to-end verification pass.


## Customer support assistant (initial rollout)

The storefront mounts `CustomerSupportChat`, which calls the Node API at `POST /api/v1/ai/support/answer`. The Node API keeps `AGENT_SERVICE_TOKEN` server-side and forwards the request to `POST /internal/v1/support/answer` in this runtime. Enable the feature explicitly with `AI_SUPPORT_ENABLED=true` on the Node API. Configure `AGENT_RUNTIME_URL` and a strong `AGENT_SERVICE_TOKEN` (at least 32 characters) on both services. In production, configure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`; the public support proxy fails closed without the shared rate limiter. The support endpoint is deterministic policy/navigation guidance and does not read customer orders or perform refunds, cancellations, payment changes or account actions.
