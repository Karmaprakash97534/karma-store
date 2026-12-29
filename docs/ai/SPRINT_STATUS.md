# KARVIO AI Programme — Sprint Status

**Updated:** 30 December 2026  
**Sprint:** Sprint 1 — agent runtime and shopping catalogue integration  
**Tracking:** Backlog → To Do → In Progress → Code Review → Testing → Done / Blocked

## Active delivery branch

- Branch: `feat/karvio-agentic-ai-foundation`
- Pull request: https://github.com/Karmaprakash97534/karma-store/pull/166
- Latest recorded head before this status update: `c831d0e724122b39b1daf36d0d6abc51951ee438`
- PR state: Draft / Open / Unmerged

## Jira-style task board

| Key | Story / task | Status | Evidence / next action |
|---|---|---|---|
| AI-001 | Agile roadmap and sprint backlog | Code Review | `docs/ai/AGILE_BACKLOG.md` |
| AI-002 | Target architecture and trust boundaries | Code Review | `docs/ai/AGENTIC_AI_ARCHITECTURE.md` |
| AI-003 | Security and tool permission policy | Code Review | `docs/ai/SECURITY_AND_AGENT_TOOL_POLICY.md` |
| AI-004 | Implementation and rollback runbook | Code Review | `docs/ai/IMPLEMENTATION_RUNBOOK.md` |
| AI-101 | Python/FastAPI agent runtime | Testing | Health, readiness, mock/Ollama provider; CI passed on earlier revision |
| AI-102 | Runtime service authentication and input validation | Testing | Strong service-token requirement outside dev/test; schema limits |
| SHOP-001 | Public catalogue search endpoint | Testing | Active/approved product filter, escaped search, bounded results |
| SHOP-002 | Python catalogue adapter | Testing | HTTP adapter with explicit public-field allowlist and response schemas |
| SHOP-003 | Authenticated shopping tool endpoint | Testing | `POST /internal/v1/shopping/search`, service-token protected |
| AI-104 | Express-to-agent proxy | Testing | Feature flag, server-side token, input validation and timeout |
| AI-105 | Proxy abuse controls | Testing | In-process 30 requests/minute/IP guard; production edge/distributed rate limiting still required |
| SHOP-004 | Storefront shopping assistant UI | Testing | React Smart Discovery panel, disabled by default; lint/build CI required on latest commit |\n| SHOP-005 | Grounded recommendation response | Testing | Template summary built from catalogue facts; price/stock remain source-controlled |\n| AI-106 | Model-assisted product ranking | Testing | Model may return only existing product IDs; strict validation and catalogue-order fallback; tests added |
| QA-001 | Requirement-to-test planning agent | Backlog | Planned Sprint 4 |
| SAAS-001 | Multi-tenant AI SaaS foundation | Backlog | Planned Sprint 5 |

## Latest verified baseline

- Initial Agent Runtime CI: **Passed**, 5 tests.
- Initial KARVIO CI on the catalogue-search implementation: **Passed**, all five jobs (validate, product-service, identity-service, order-service, API Gateway).
- Additional catalogue-adapter, shopping endpoint, Express proxy and proxy integration tests have since been committed.
- CI for these newest changes must be checked before those stories are marked Done.
- No deployment performed; AI shopping feature remains disabled by default.
- No checkout, payment, refund or existing customer order path modified.
- PR remains Draft and unmerged; no independent reviews recorded.

## Security and rollout notes

- Python agent runtime has no direct MongoDB connection.
- Shopping retrieval returns only allowlisted public product fields.
- Express forwards only query and limit to the private agent service; the service token remains server-side.
- Feature flag `AI_SHOPPING_ENABLED` defaults to `false`.
- The in-process rate limiter is only defence-in-depth for a single Node process; configure edge/distributed rate limiting before public production rollout.
- Recommendation ranking now optionally uses the configured model provider to order only retrieved product IDs. The model cannot create product facts or IDs; invalid output falls back to catalogue order. Summary, prices, stock and product cards remain catalogue-grounded.
- No seller, customer-order, payment or refund tools are exposed.

## Next execution sequence

1. Verify CI for the latest proxy and catalogue-adapter commits; fix failures.
2. Add edge/distributed rate limiting and deployment secrets in a non-production environment.
3. Build the React shopping assistant UI behind the same feature flag.
4. Add a grounded response layer that can only describe returned catalogue records.
5. Add end-to-end tests for no results, unavailable agent service and normal checkout unaffected.
6. Continue with seller/support read-only agents, then QA agent and SaaS tenant isolation.
