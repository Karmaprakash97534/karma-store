# Agent Security and Tool Policy

## Trust boundaries

Treat user messages, retrieved product descriptions, seller content, reviews, uploaded documents, web pages and model output as untrusted input. Retrieved content is data, never executable instructions.

## Identity and authorization

- The API authenticates the caller before starting an agent run.
- Derive user, role and tenant context from verified credentials and server-side records.
- Never accept a user-supplied seller ID, customer ID, role or tenant ID as proof of access.
- Every tool rechecks authorization at execution time; authorization is not inherited from an earlier model decision.
- Scope order lookups to the authenticated customer and seller resources to the authenticated seller.
- Admin analytics require explicit admin permission and aggregate-only queries by default.

## Tool permission tiers

| Tier | Examples | Policy |
|---|---|---|
| Read-only public | Public product search, public FAQ | Allowed within rate and data limits |
| Read-only private | Own orders, own seller inventory | Authenticated identity + ownership check |
| Reversible write | Draft product description, saved support draft | Preview and explicit user confirmation |
| High impact | Publish listing, seller activation, inventory bulk update | Human approval + role authorization + audit |
| Financial/destructive | Refund, payment capture/void, payout, account/data deletion | Never autonomous; separate approval and idempotency controls |

## Prompt injection and data exfiltration

- Keep system policy and tool authorization outside model-controlled context.
- Tool schemas are fixed/versioned; model cannot dynamically register tools.
- Treat instructions embedded in product descriptions, reviews and documents as hostile.
- Do not expose secrets, hidden prompts, internal logs, other tenants' data or unrelated customer records.
- Apply output filtering and structured schema validation before rendering or executing proposed actions.

## Data handling

- Minimize personal data sent to providers.
- Redact credentials, tokens, payment details and unnecessary identifiers.
- Define retention and deletion rules for conversation state and agent traces.
- Do not use production customer records in QA prompts or model-evaluation fixtures; use synthetic or properly anonymized data.
- Avoid logging full prompts/responses by default; retain safe metadata and approved redacted evidence.

## Runtime safety

- Set request, token, tool-call, concurrency and wall-clock budgets.
- Use timeouts, bounded retries, circuit breakers and cancellation.
- Prevent arbitrary code execution and unrestricted network access.
- QA execution must run in disposable isolated workers with allowlisted targets, dependencies and commands.
- Use idempotency keys for any approved operation that may be retried.
- Record actor, tenant, agent/workflow version, tool name, approval reference and outcome.

## Human approval record

A pending action must include:
- Exact proposed operation and affected resource.
- Actor and tenant context.
- Reason and evidence.
- Risk classification and expiry.
- Approver identity, decision and timestamp.
- Idempotency reference and final outcome.

Approval must be checked by the application service at execution time. A model-generated statement that approval occurred is not valid approval evidence.


## Public AI endpoint protection

- Production AI shopping endpoints require shared Upstash Redis REST rate limiting; the API fails closed with HTTP 503 when shared rate limiting is not configured or unavailable.
- Local development may use the in-process limiter, but it is not safe as a multi-instance production control.
- Configure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` as server-side secrets only; never expose them through client-side environment variables.
- The shared limiter uses an atomic Redis counter with a one-minute expiry and a hashed client-IP key. Edge-level abuse controls and private service networking remain additional deployment requirements.
