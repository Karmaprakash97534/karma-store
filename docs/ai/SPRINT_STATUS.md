# KARVIO AI Programme — Sprint Status

**Updated:** 30 December 2026  
**Sprint:** Sprint 0 / Sprint 1 foundation  
**Tracking:** Backlog → To Do → In Progress → Code Review → Testing → Done / Blocked

## Active delivery branch

- Branch: `feat/karvio-agentic-ai-foundation`
- Pull request: https://github.com/Karmaprakash97534/karma-store/pull/166
- Current head: `bfb8a82c7bf308951361617b520de70b6412a141`
- PR state: Draft / Open / Unmerged

## Jira-style task board

| Key | Story / task | Status | Evidence / next action |
|---|---|---|---|
| AI-001 | Agentic AI roadmap and sprint backlog | Code Review | `docs/ai/AGILE_BACKLOG.md`; review scope and priorities |
| AI-002 | Target architecture and trust boundaries | Code Review | `docs/ai/AGENTIC_AI_ARCHITECTURE.md` |
| AI-003 | Security and tool permission policy | Code Review | `docs/ai/SECURITY_AND_AGENT_TOOL_POLICY.md` |
| AI-004 | Implementation and rollback runbook | Code Review | `docs/ai/IMPLEMENTATION_RUNBOOK.md` |
| AI-101 | Python/FastAPI agent runtime skeleton | Testing | Runtime CI passed an earlier revision (5 tests); latest commit CI is queued |
| AI-102 | Mock and Ollama provider abstraction | Testing | Provider boundary and mock mode implemented; latest commit CI pending |
| AI-103 | Runtime service authentication and input bounds | Testing | Bearer-token check and schema/input limits added; latest commit CI pending |
| SHOP-001 | Bounded public catalogue search endpoint | Testing | Route and MongoDB integration test added; latest KARVIO CI is queued |
| AI-104 | Express-to-agent authenticated integration | Backlog | Depends on service deployment/configuration and integration contract review |
| SHOP-002 | Grounded shopping agent workflow | Backlog | Depends on catalogue search contract and provider evaluation |
| QA-001 | Requirement-to-test planning agent | Backlog | Sprint 4 |
| SAAS-001 | Multi-tenant AI SaaS foundation | Backlog | Sprint 5 |

## Latest validation snapshot

- Agent Runtime CI for the initial runtime implementation: **Passed**, 5 tests.
- Latest head commit CI: **Queued** at last check for both Agent Runtime CI and KARVIO CI.
- No deployment was performed.
- No marketplace checkout, payment or refund path was modified.
- No PR merge performed; independent review remains outstanding.

## Current blockers / decisions

1. Latest workflow results must be green before moving implementation stories to Done.
2. Confirm existing public product-search response contract with the application team.
3. Add the Express-to-agent call only after service URL and strong service token are configured in a non-production environment.
4. Do not expose private customer order data until customer identity and ownership checks are confirmed on the selected base branch.
5. SaaS tenant model and external onboarding remain later-sprint work.

## Next execution sequence

1. Inspect latest CI logs and fix any failures.
2. Complete code review of the public catalogue search filter and output projection.
3. Add a typed catalogue-search adapter in the agent runtime.
4. Add a feature-flagged Express integration using a server-side service credential.
5. Add an end-to-end test proving the storefront remains usable when the AI runtime is unavailable.
