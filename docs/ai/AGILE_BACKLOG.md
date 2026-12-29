# KARVIO AI Programme — Agile Backlog

**Planning baseline:** 30 December 2026  
**Cadence:** two-week sprints (planning assumption; adjust to team capacity)  
**Tracking columns:** Backlog → To Do → In Progress → Code Review → Testing → Done / Blocked

## Programme epics

| Epic | Outcome | Priority |
|---|---|---|
| AI-EPIC-01 Platform foundation | Secure provider gateway, run lifecycle, telemetry | P0 |
| AI-EPIC-02 Shopping assistant | Grounded product discovery and recommendations | P0 |
| AI-EPIC-03 Seller copilot | Seller-scoped catalogue and operations help | P1 |
| AI-EPIC-04 Customer support | Order-aware, policy-grounded support and escalation | P1 |
| AI-EPIC-05 QA automation | Requirement-to-test workflow and isolated execution | P1 |
| AI-EPIC-06 Business insights | Admin-only aggregate reporting assistant | P2 |
| AI-EPIC-07 AI SaaS | Tenant onboarding, API access, metering and admin | P2 |
| AI-EPIC-08 Production readiness | Security, evaluation, load, reliability and deployment | P0 |

## Sprint plan

### Sprint 0 — Discovery and design
- AI-001: Map existing authentication, route conventions, product APIs and service boundaries.
- AI-002: Confirm repository CI, test commands, deployment topology and secrets handling.
- AI-003: Approve agent architecture, data flow, threat model and provider policy.
- AI-004: Define tool contracts and role/tenant permission matrix.
- AI-005: Create evaluation dataset from synthetic catalogue/support scenarios.

**Exit criteria:** architecture and threat model reviewed; no direct model-to-database path; baseline CI known; first read-only tool contract approved.

### Sprint 1 — AI platform foundation
- AI-101: Add isolated Python agent service skeleton and health endpoint.
- AI-102: Add model-provider interface with environment-based configuration.
- AI-103: Add request schema validation, request IDs, timeouts and bounded token/tool budgets.
- AI-104: Add authenticated Express-to-agent service integration.
- AI-105: Add structured audit events and redaction rules.
- AI-106: Add feature flag and safe disabled/unavailable fallback.

**Acceptance:** unauthenticated requests rejected; provider secrets are server-side only; timeouts return controlled errors; normal marketplace journeys work when AI service is offline.

### Sprint 2 — Shopping assistant MVP
- AI-201: Implement typed product-search tool backed by existing catalogue API.
- AI-202: Implement shopping intent parser and bounded workflow.
- AI-203: Ground price, stock, title and product links exclusively in tool results.
- AI-204: Add product recommendation UI behind feature flag.
- AI-205: Add golden tests for no results, out-of-stock, ambiguous requests, prompt injection and stale data.

**Acceptance:** no fabricated products/prices/stock; every recommendation maps to returned product IDs; unauthorized data access tests pass; AI failure does not block search or checkout.

### Sprint 3 — Seller and support agents
- AI-301: Seller-scoped read-only product and inventory tools.
- AI-302: Seller copilot with suggested changes shown as preview only.
- AI-303: Customer-owned order lookup tool after identity verification.
- AI-304: Policy/FAQ retrieval with source references.
- AI-305: Human escalation and approval queue for sensitive cases.

**Acceptance:** cross-seller and cross-customer access tests fail closed; no direct writes; refund/payment requests escalate; support answers cite approved policy/order evidence.

### Sprint 4 — QA automation agent
- AI-401: Requirement-to-test scenario schema and traceability.
- AI-402: Playwright test generation in a constrained workspace.
- AI-403: Isolated worker runner for allowlisted non-production targets.
- AI-404: Capture screenshots, traces, logs and test result metadata.
- AI-405: Defect classification and human-reviewed report export.

**Acceptance:** generated tests are reviewed before merge; workers cannot access production secrets; no arbitrary shell commands; test reports distinguish product, test and environment failures.

### Sprint 5 — SaaS foundation and analytics
- AI-501: Tenant identity resolution and tenant-scoped data access.
- AI-502: Tenant configuration, model allowlists and tool permissions.
- AI-503: API key lifecycle with hashed-at-rest secrets and rotation.
- AI-504: Usage metering, per-tenant quotas and abuse controls.
- AI-505: Admin-only aggregate business insights assistant.

**Acceptance:** tenant-isolation adversarial tests pass; API keys are never returned after creation; quotas enforced server-side; no cross-tenant cache/job leakage.

### Sprint 6 — Production hardening
- AI-601: Threat-model review and prompt-injection/tool-abuse tests.
- AI-602: Load, concurrency, latency and provider-outage tests.
- AI-603: Evaluation gates and model/version regression suite.
- AI-604: Observability dashboards, alerting and runbook.
- AI-605: Staged rollout, rollback and incident response procedures.

**Acceptance:** security and evaluation gates pass; rollback verified; runbooks and retention policy documented; production release explicitly approved.

## Definition of Ready

A story is Ready only when it has:
- User/business outcome and named persona.
- Acceptance criteria and negative/security cases.
- API/data dependencies and owner.
- Test approach and observable completion evidence.
- Privacy, permission and failure-mode considerations.

## Definition of Done

- Implementation reviewed; no secrets or unsafe permissions.
- Unit/integration/security tests pass.
- Relevant UI/API and regression tests pass.
- Logs and metrics avoid sensitive data.
- Documentation and operational notes updated.
- Feature flag and rollback path exist for user-facing rollout.
- Evidence attached to the issue/PR; only then move to Done.

## Release gates

- Do not merge stacked or dependent PRs without checking dependency order.
- Do not merge if required CI is failing or unverified.
- Deployment-provider quota failures are recorded separately from code CI.
- Never enable live payments or refunds through an agent without provider verification, authorization and explicit human approval.
