# KARVIO — Enterprise Upgrade and 1M-User Scalability Plan

**Status:** Engineering plan / not yet deployed infrastructure  
**Baseline reviewed:** `main` at `ce6db98ef1bd7db3daf27fd58f56eeafdb24531f`  
**Objective:** Evolve the current marketplace safely toward a service capable of supporting 1 million registered users. This is a design target, not a claim that the current deployment has that capacity.

## 1. Current baseline and constraints

The repository currently contains:
- React 19 + Vite customer storefront.
- Express 5 + MongoDB/Mongoose API.
- Angular admin/seller portal.
- Separate Spring Boot foundations for API gateway, identity, product and order services.
- Vercel storefront and Render API deployment configuration.
- GitHub Actions checks for frontend, backend/MongoDB integration and Java services.

Important current constraints:
- Existing Render configuration uses the free plan; this is not an enterprise capacity baseline.
- The AWS architecture is a proposal. No AWS infrastructure should be considered provisioned from this document.
- The Spring services are foundations; do not route production traffic to them until feature parity, authentication, data ownership, observability and migration tests are complete.
- Payment, refunds, carrier fulfilment, customer account lifecycle and operational workflows need end-to-end verification before a broad public launch.

## 2. Capacity model — assumptions to validate

“One million users” is not a single load number. Capacity depends on daily activity, concurrency, request mix, catalogue size, checkout conversion and campaign spikes.

Use this provisional planning envelope for load-test design; replace it with measured analytics before infrastructure commitments:

| Dimension | Initial planning assumption |
|---|---:|
| Registered accounts | 1,000,000 |
| Daily active users | 100,000 |
| Peak concurrent sessions | 5,000 |
| Peak API request rate | 1,000 requests/second |
| Burst test | 2,000 requests/second for 5 minutes |
| Availability objective | 99.9% monthly for customer-facing API |
| Read latency objective | p95 under 300 ms for cached/read catalogue APIs |
| Write latency objective | p95 under 700 ms for normal order/account writes |
| Error objective | under 0.1% server errors, excluding validated client errors |

These are test targets, not current measured performance or guarantees. Define separate SLOs for checkout, payment webhooks, search and admin operations. Do not claim readiness until repeatable load tests meet agreed targets with headroom.

## 3. Target architecture

### Edge and frontend
- Keep Vercel as the current frontend host during the first stages.
- Use CDN caching for versioned static assets and public product media.
- Introduce AWS CloudFront + private S3 origin for product media when an approved AWS migration begins.
- Upload media through short-lived, scoped pre-signed URLs; validate MIME type, file size, dimensions and ownership. Keep originals private and serve approved derivatives.

### API and services
- Near term: modularize the Express API by bounded domain; avoid a risky all-at-once rewrite.
- Put stateless API instances behind a managed load balancer when moving to AWS; ECS Fargate is the default first target. Evaluate EKS only when operational complexity and workload justify Kubernetes.
- Keep Spring Boot services isolated behind internal interfaces until each has parity and contract tests. Extract a domain only when independent scaling, deployment ownership or isolation provides measurable value.
- Define explicit service ownership for identity, catalogue, pricing/inventory, cart/checkout, orders, payments, seller, fulfilment and notifications.
- Use API versioning and OpenAPI contracts. Add request IDs and idempotency keys to retryable writes.

### Data and asynchronous processing
- Keep MongoDB as the system of record during the first scaling stages; benchmark Atlas tier, connection limits, indexes, replica-set topology, backups and restore time.
- Create and validate compound indexes from real query patterns. Avoid unbounded list queries; require pagination and bounded page sizes.
- Use Redis/ElastiCache for short-lived hot catalogue/search data, rate-limit counters and carefully invalidated cache entries. Never cache authorization decisions across users.
- Use SQS for asynchronous, retryable work such as notifications, image processing and post-order events. Add a transactional outbox before publishing critical order/payment events.
- Make consumers idempotent; configure dead-letter queues, retry limits and replay procedures. Never acknowledge an order as complete solely because a queue message was accepted.
- Keep payment state transitions driven by verified provider callbacks and reconciliation, not client claims.

### Security and operations
- Store runtime secrets in a managed secret store; grant least-privilege task roles and rotate credentials.
- Enforce MFA for privileged staff, role-based permissions, short-lived sessions, refresh-token rotation and security audit trails.
- Verify payment webhook signatures against raw request bytes and reject replay/duplicate events.
- Apply WAF/bot controls, per-route rate limits, input validation, dependency scanning and secure headers.
- Emit structured logs, metrics and traces with correlation IDs. Alert on error rate, latency, saturation, queue age, DB connection pressure, payment failures and suspicious auth activity.
- Maintain encrypted backups and test restoration regularly. Define RPO/RTO with the business before production cutover.

## 4. Delivery roadmap and acceptance gates

### Phase 0 — Baseline and production safety
**Deliverables**
- Inventory current routes, data models, indexes, environment variables, deployment targets and CI checks.
- Add a staging environment and a documented rollback path.
- Remove unused/backend-only secrets from frontend hosting; rotate any credential suspected of exposure.
- Add health/readiness distinction, structured request logging and correlation IDs.
- Document SLOs and capture a baseline with repeatable smoke and load tests.

**Acceptance**
- No secrets in browser bundles or Git history.
- Staging smoke tests pass for catalogue, auth, cart, COD order, admin and seller flows.
- Backup restore drill is recorded.
- Production deployment can be rolled back to a known-good immutable release.

### Phase 1 — Modular monolith and data performance
**Deliverables**
- Separate domain modules and repositories for identity, catalogue, inventory, orders, payments, sellers and fulfilment.
- Add cursor pagination, strict page-size limits and query/index tests.
- Add idempotency for order creation and payment initiation.
- Add transactional outbox and background-worker contract.
- Add cache-aside only for measured hot read paths with explicit invalidation.

**Acceptance**
- No duplicate order or payment attempt from retried requests.
- Query plans use intended indexes on representative datasets.
- Load test records throughput, p50/p95/p99 latency, error rate, CPU, memory and DB connections.
- Cache outage degrades safely to the database within tested limits.

### Phase 2 — Marketplace operational completeness
**Deliverables**
- Customer accounts, secure recovery and account history.
- Seller onboarding/KYC workflow, inventory reservations, commission ledger and settlement reconciliation.
- Returns, refunds, disputes and shipment lifecycle.
- Payment provider sandbox end-to-end flow and webhook reconciliation.
- Admin RBAC, MFA and immutable audit events.

**Acceptance**
- End-to-end tests cover happy paths and failure/retry paths.
- Inventory cannot become negative under concurrent checkout.
- Refund and settlement totals reconcile against immutable ledger entries.
- Privileged actions are attributable to an authenticated staff identity.

### Phase 3 — AWS scale-out
**Deliverables**
- Provision infrastructure through reviewed IaC (Terraform or AWS CDK), not manual console-only changes.
- AWS ECS Fargate + ALB for stateless API/worker tasks; S3 + CloudFront for media; SQS/DLQ for async processing; Secrets Manager; CloudWatch; IAM; optional WAF.
- Multi-AZ database deployment or managed MongoDB Atlas topology with tested failover.
- Autoscaling based on CPU plus request/queue metrics; set minimum healthy capacity and safe deployment surge.
- Separate staging and production accounts/environments where practical.

**Acceptance**
- Infrastructure changes are peer-reviewed and reproducible from IaC.
- Load test meets approved SLOs at the agreed peak envelope with at least 2x burst headroom.
- Failover, queue redrive, backup restore and rollback drills pass.
- Cost budgets and anomaly alerts are enabled before scaling traffic.

### Phase 4 — Controlled migration and continuous improvement
**Deliverables**
- Canary or weighted traffic migration with health-based rollback.
- Domain-by-domain extraction of Spring services only where justified by measured bottlenecks or team boundaries.
- Search infrastructure (managed search/OpenSearch) only when MongoDB search and indexes no longer meet relevance/latency needs.
- Capacity reviews after campaigns and quarterly resilience exercises.

**Acceptance**
- No unplanned downtime or data divergence during cutover.
- Payment/order reconciliation is clean before and after migration.
- Error budget and SLO dashboards are reviewed before increasing traffic.

## 5. DSA and performance engineering

Use data structures where they solve a measured problem:
- HashMap/Set: deduplicate cart lines and constant-time in-memory lookups.
- Trie or a managed search index: autocomplete only after relevance and latency requirements are defined.
- Heap: maintain top-N trending/deal candidates from pre-aggregated events, not recompute full-catalogue rankings per request.
- Queue: isolate slow side effects and absorb short traffic spikes.
- LRU/TTL cache: bound memory and age out non-authoritative read data.
- Graph: use only for explicit recommendation or fulfilment relationship problems; do not add complexity without a product requirement.

## 6. Required verification suite

Every release should run:
1. Lint, unit and integration tests for React, Express/MongoDB and each Spring service.
2. API contract tests for authentication, pagination, validation, idempotency and error shapes.
3. End-to-end tests for customer, seller and admin journeys.
4. Security checks: dependency audit, secret scan, authorization matrix, rate-limit tests and webhook signature/replay tests.
5. Load and soak tests with representative catalogue and order data.
6. Resilience tests for Redis, database failover, queue delay/DLQ and provider timeout.
7. Deployment smoke tests and rollback rehearsal.

Do not use production customer data in test fixtures. Use synthetic or anonymized data and keep test credentials separate.

## 7. Release and rollback policy

- Build once and promote the same immutable artifact through staging and production.
- Deploy only after required CI jobs, security checks, migration checks and staging smoke tests pass.
- Use backward-compatible expand/migrate/contract database changes.
- Keep feature flags for high-risk changes; do not enable unfinished payments or fulfilment integrations.
- Stop rollout automatically on SLO breach, elevated 5xx, failed health checks or payment/order reconciliation mismatch.
- Roll back application artifacts first; use forward fixes for irreversible data changes unless a rehearsed restore procedure is approved.
- Never run destructive production migrations, catalogue imports or seed scripts as part of an unreviewed deploy.

## 8. Immediate next engineering increments

1. Add API request correlation and structured error telemetry.
2. Add route-level pagination/limits and query/index audit.
3. Add idempotency and concurrency tests for order/payment write paths.
4. Add staging deployment and smoke-test workflow.
5. Build synthetic load-test scenarios and publish baseline reports.
6. Complete staff MFA/RBAC/audit and customer identity before expanding traffic.
7. Only then plan AWS infrastructure provisioning with a costed, reviewed IaC change.

## Definition of “1M-user ready”

KARVIO is not 1M-user ready merely because the code compiles, a health endpoint responds or AWS services are listed. Readiness requires measured capacity against an agreed workload, security review, end-to-end marketplace operations, recovery drills, SLO dashboards, cost controls and a verified rollback path.
