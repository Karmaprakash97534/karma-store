# KARVIO Read-Only Repository Audit

**Audit date:** 2026-12-30  
**Scope:** GitHub source on `feature/karvio-completion`; no production credentials, customer records, database writes, environment changes, or deployments accessed.

## Verified architecture

- React 19 + Vite storefront (`client/`).
- Express 5 + Mongoose API (`server/`), currently documented to support COD checkout.
- Angular admin/seller portal (`admin-angular/`).
- Java 21/Spring Boot services for identity, order, product, and API gateway exist as separate foundations.
- GitHub Actions CI covers frontend lint/build, Node utility and MongoDB integration tests, Angular build, and Java service tests.

## Confirmed strengths

1. Checkout recalculates prices from active database products, checks seller status and selected sizes, and decrements stock inside a MongoDB transaction with the order creation.
2. Public order tracking and return-request routes validate order ID + checkout phone and apply rate limits; tracking response intentionally excludes the delivery address.
3. Admin login uses timing-safe password comparison, a minimum configured password length, short-lived signed tokens, and a shared MongoDB-backed IP rate limit.
4. Payment groundwork exists: a payment-attempt model with unique idempotency/provider identifiers and a raw-body Razorpay webhook mount are present.
5. The latest known `main` CI run was green (run #793, commit `0c2e9ea97dfee536d66ed833725934b6f3edc404`). This is evidence for `main` only, not this feature branch.

## Gaps and release blockers

### Customer identity
- The Java identity service currently has register/login endpoints and BCrypt password hashing.
- Its README explicitly says password reset, email verification, rate limiting, account lockout, audit pipeline, and production user migration are not implemented.
- The identity service is not connected to the API gateway or production frontend. Do not present it as the live customer account system.

### Online payments
- `docs/RAZORPAY_TEST_MODE.md` describes the current stage as signature-verification/test-key primitives only.
- The documented next stage is server-created Razorpay Orders, persisted payment attempts, webhook processing, and customer checkout UI.
- The presence of a webhook route and payment-attempt schema alone does not prove a complete, safe payment flow. Keep online payment acceptance and live credentials disabled until end-to-end test-mode verification is complete.
- Root README currently describes COD checkout. Update public claims only after implementation and QA.

### Deployment verification
- The deployment URLs in repository documentation are references, not proof of current availability.
- Live storefront/API health could not be independently verified in this audit. No production change was attempted.

## Next implementation sequence

1. Add targeted integration tests around COD checkout: client-supplied price tampering, inactive products/sellers, invalid sizes, duplicate product lines, concurrent stock contention, and transaction rollback.
2. Complete Razorpay test-mode order creation and payment state machine behind disabled-by-default configuration; verify signature, amount/currency, duplicate/out-of-order webhooks, and failed/abandoned payment stock handling.
3. Wire customer identity only after reset/email verification, abuse controls, gateway integration, migration, and staging E2E tests exist.
4. Add browser E2E coverage for customer checkout, seller ownership/moderation, and admin operations.
5. Run branch CI and staging QA before opening a reviewable release PR.

## Safety boundary

This audit and all current commits are confined to `feature/karvio-completion`. Production remains untouched. Merge, live credentials, production environment changes, and deployment require separate explicit approval.
