# KARVIO Agentic AI — Target Architecture

**Status:** Proposed architecture; implementation must follow reviewed milestones.  
**Branch:** `feat/karvio-agentic-ai-foundation`

## Goals

Build three coordinated products on a shared, secure agent platform:

1. KARVIO marketplace assistants (shopping, seller, support, business insights).
2. AI QA automation (test planning, test generation, controlled execution, evidence-based defect triage).
3. Independent multi-tenant AI SaaS (tenant configuration, API access, usage metering and administration).

## Existing system boundaries

The existing React/Vite storefront, Angular admin/seller portal, Express API, MongoDB data store and Java service modules remain authoritative for commerce and identity operations. AI services integrate through authenticated application APIs. They must not read or mutate production MongoDB collections directly.

## Logical architecture

```mermaid
flowchart TB
  subgraph Clients
    SHOP[React Storefront]
    PORTAL[Angular Admin / Seller]
    SAAS[External SaaS Clients]
  end
  EDGE[Existing Express API / API Gateway]
  IAM[Identity, RBAC and Tenant Context]
  AIGW[AI Gateway: provider routing, quotas, redaction]
  ORCH[Python Agent Runtime: graph workflows]
  REG[Versioned Tool Registry]
  CATALOG[Product and Inventory APIs]
  ORDERS[Order and Support APIs]
  SELLER[Seller APIs]
  QA[Isolated QA Worker Pool]
  EVAL[Evaluation and Safety Harness]
  DB[(MongoDB: app-owned records)]
  REDIS[(Redis: cache, rate limits, job state)]
  QUEUE[Durable Job Queue]
  MODEL[Hosted Model / Local Ollama]
  TELEMETRY[Audit Logs, Metrics and Traces]

  SHOP --> EDGE
  PORTAL --> EDGE
  SAAS --> EDGE
  EDGE --> IAM --> AIGW --> ORCH
  ORCH --> REG
  REG --> CATALOG
  REG --> ORDERS
  REG --> SELLER
  ORCH --> MODEL
  ORCH --> QUEUE --> QA
  ORCH --> EVAL
  EDGE --> DB
  ORCH --> DB
  ORCH --> REDIS
  EDGE --> TELEMETRY
  ORCH --> TELEMETRY
  QA --> TELEMETRY
```

## Service responsibilities

| Component | Responsibility | Must not do |
|---|---|---|
| Express/API Gateway | Authenticate callers, enforce request limits, forward tenant and user context | Trust tenant IDs supplied only in request bodies |
| AI Gateway | Provider selection, model policy, token budgets, timeouts, retries, redaction | Hold unrestricted commerce permissions |
| Agent Runtime | Execute bounded graph workflows, maintain typed state, request approval | Execute arbitrary code or invent business facts |
| Tool Registry | Expose versioned, schema-validated application capabilities | Provide direct database access to models |
| QA Workers | Run allowlisted tests in disposable isolated workers | Access production secrets or production customer data |
| Evaluation Harness | Golden datasets, regression tests, safety tests and quality gates | Treat model self-evaluation as sufficient evidence |
| Audit/Telemetry | Record actor, tenant, tool, decision, approval and outcome | Log credentials, payment data or unnecessary personal data |

## Agent workflows

### Shopping agent (read-only first)
1. Authenticate or establish guest context.
2. Parse shopping intent into a validated search schema.
3. Call product search/filter APIs.
4. Retrieve current price and availability from the commerce API.
5. Rank only returned eligible products; explain why.
6. Return product IDs and source-backed fields with a clear fallback when no result exists.

### Seller copilot
1. Authenticate seller and resolve seller ID from verified identity.
2. Fetch only that seller's products/orders through existing authorization-aware APIs.
3. Explain catalogue, stock and fulfilment data.
4. Prepare suggested edits as a preview.
5. Require explicit confirmation and server-side authorization before any write.

### Customer support agent
1. Verify customer identity before accessing private order data.
2. Search public policy/FAQ content first.
3. Fetch only orders owned by the authenticated customer.
4. Draft support response with evidence and confidence.
5. Escalate disputes, refunds, payment issues and uncertain cases to a human.

### Business insights agent
1. Require an authorized admin role and tenant scope.
2. Query approved aggregate analytics endpoints.
3. Return metrics with time window, filters and data freshness.
4. Do not expose row-level customer personal data unless a separately approved use case requires it.

### QA automation agent
1. Accept a requirement or ticket and identify the target environment.
2. Generate test scenarios and trace each scenario to acceptance criteria.
3. Generate proposed Playwright/Selenium tests in a constrained workspace.
4. Run only allowlisted suites against non-production test environments.
5. Collect logs, screenshots and traces; classify failures as product defect, test issue or environment issue.
6. Create a proposed defect report; human review before external ticket creation or code changes.

## SaaS tenant model

- Resolve tenant from verified API key/session claims, never from an untrusted body field.
- Every SaaS-owned record carries tenant ID and is queried through tenant-scoped repository functions.
- Separate tenant configuration, model policy, tool permissions, quotas, retention and audit access.
- Enforce per-tenant rate, concurrency and token budgets.
- Use a tenant-isolation test suite that attempts cross-tenant reads, writes, cache-key collisions and job-result access.
- Consider separate databases or encryption keys for higher isolation tiers only after threat and cost review.

## Model provider abstraction

Define a provider interface with:
- `generate()`, `stream()`, structured-output support and capability metadata.
- Explicit provider/model allowlists per environment and tenant.
- Timeouts, bounded retries, circuit breakers and spend/token limits.
- No provider fallback that silently changes privacy or data residency policy.
- Hosted provider for approved production workloads; Ollama for local development and explicitly approved deployments.

## Data and state

- MongoDB stores application-owned conversations metadata, agent runs, tenant configuration, approval records and audit references.
- Redis is optional initially; add it for distributed rate limiting, short-lived cache and coordination.
- Queue long-running QA jobs and asynchronous tasks; never block commerce checkout on an agent run.
- Persist only necessary conversation state with configurable retention and deletion policy.
- Do not send secrets, raw payment credentials or unnecessary PII to model providers.

## API contract direction

Initial endpoints should be versioned and narrow:
- `POST /api/v1/ai/chat` — authenticated, bounded assistant request.
- `POST /api/v1/ai/agent-runs` — create an asynchronous run for supported workflows.
- `GET /api/v1/ai/agent-runs/:runId` — caller- and tenant-scoped run status.
- `POST /api/v1/ai/agent-runs/:runId/approvals` — approve/reject a specific pending action.
- `GET /api/v1/ai/usage` — tenant-scoped usage summary for authorized admins.

These are proposed contracts, not claims that the endpoints already exist. Validate against existing route conventions before implementation.

## Non-functional targets to establish

- p95 latency budgets separately for synchronous chat and asynchronous jobs.
- Explicit per-request token, time and tool-call budgets.
- Availability and recovery objectives for the AI layer independent of checkout.
- Audit coverage for every tool invocation and approval transition.
- Evaluation gates for factuality/grounding, tool correctness, prompt injection resistance and tenant isolation.
- Graceful degradation: if AI is unavailable, normal shopping and checkout continue.

## Rollout

1. Local-only read-only prototype with synthetic data.
2. Staging integration with authenticated product search.
3. Shopping assistant beta behind a feature flag.
4. Seller/support read-only pilots.
5. QA agent on isolated test environments.
6. SaaS tenant onboarding after isolation and abuse testing.
7. Carefully approved write tools only after security review and auditable human approval.
