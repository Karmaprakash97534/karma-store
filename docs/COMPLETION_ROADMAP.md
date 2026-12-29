# KARVIO Completion Roadmap

This roadmap tracks work on the isolated `feature/karvio-completion` branch. **Microservices are explicitly out of scope** for this completion pass; focus is the existing React storefront, Express/MongoDB API, and Angular admin/seller portal. The `main` branch and production deployments must remain unchanged until the owner explicitly approves a reviewed pull request and deployment.

## Baseline verified from the repository

- React/Vite customer storefront with catalogue search, category/brand/price/rating/stock filters, wishlist, cart, and COD checkout.
- Express/Mongoose API for products, orders, sellers, and admin workflows.
- Angular admin/seller portal with its own build.
- Razorpay webhook route exists; end-to-end payment readiness is not assumed.
- GitHub Actions currently runs frontend lint/build, backend tests, Angular build, and Java service tests.

## Completion workstreams

### P0 — Establish safe baseline
- [ ] Run and record the non-microservice CI checks on this branch (React, Express/MongoDB, Angular).
- [ ] Verify deployed API health, CORS, and production frontend API configuration without changing production.
- [x] Review auth, authorization, validation, rate limiting, error handling, and secret handling (findings in `docs/READ_ONLY_AUDIT.md`).
- [ ] Add or repair automated tests for customer checkout, order status, seller ownership, and admin authorization.

### P1 — Customer experience
- [x] Add the first KARVIO AI shopping assistant slice: React chat widget, server-side Responses API adapter, approved-catalogue context, input limits, timeout, and basic IP throttling.
- [x] Keep the AI widget disabled by default; require an explicit staging-only `VITE_ENABLE_AI_ASSISTANT=true` build flag.
- [ ] Configure an OpenAI API key and model only in staging backend secrets; verify status and end-to-end responses without production credentials.
- [ ] Replace process-local AI throttling with a shared persistent limiter before multi-instance or broad public rollout.
- [ ] Add AI endpoint integration tests and evaluate hallucination, prompt-injection, abuse, latency, and provider-error behavior.
- [ ] Implement customer accounts and secure sign-in/sign-out.
- [ ] Implement password reset with expiring, single-use tokens and non-enumerating responses.
- [ ] Add customer order history and protected order tracking.
- [ ] Improve accessibility, mobile navigation, loading, empty, and error states.

### P1 — Commerce correctness
- [x] Inspect server-side pricing, shipping, stock decrement, and transaction behavior; add focused regression coverage before calling it complete (see audit).
- [ ] Complete Razorpay order creation, signature verification, webhook idempotency, and payment-state reconciliation before advertising online payments (current docs indicate only groundwork is complete).
- [ ] Add return/refund request lifecycle and audit trail.
- [ ] Add shipping-provider integration behind configuration and tests.

### P1 — Seller and admin operations
- [ ] Verify seller onboarding, approval, ownership enforcement, product moderation, and order workflows.
- [ ] Replace shared admin-password access with managed identities/roles and auditable actions where feasible.
- [ ] Add pagination, filtering, and operational error states to management screens.

### P2 — Release readiness
- [ ] Add end-to-end browser tests for customer, seller, and admin journeys in the existing web application.
- [ ] Add dependency/security checks and CI coverage for the existing web application only.
- [ ] Document environment variables, backup/restore, monitoring, incident response, and deployment rollback.
- [ ] Perform staging QA and produce a release checklist.

## Release gates

1. No production database writes, production environment changes, or production deployments during this work.
2. Never commit real credentials, customer data, or payment secrets.
3. Do not enable live payments until payment tests and webhook verification pass.
4. Keep changes on this feature branch and submit a pull request for review.
5. Merge or deploy only after explicit owner approval.

## Status

- [x] Created isolated feature branch from `main`.
- [x] Complete read-only source audit and record findings (`docs/READ_ONLY_AUDIT.md`).
- [ ] Run branch CI and complete read-only deployment checks.
- [x] Add initial KARVIO AI assistant implementation on the feature branch; provider configuration and staging verification remain pending.
- [ ] Implementation and regression testing.

## Scope decision — 2026-12-30

- [x] Exclude Java/Spring microservices and API gateway from this completion pass, as requested.
- [x] Add checkout regression coverage for trusted database pricing, duplicate product lines, inactive products, and invalid sizes in `server/src/integration/orderCheckout.integration.test.js`.
- [ ] Run the Express/MongoDB integration suite and React/Angular checks; no test run is claimed until CI or a local runner reports the result.
- [x] Add AI assistant helper tests to the existing backend test glob and AI route/helper syntax checks to CI.
