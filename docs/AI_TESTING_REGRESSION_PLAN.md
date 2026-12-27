# KARVIO Marketplace Regression Test Plan

## Purpose
Define a repeatable regression checklist for the marketplace. This document describes tests to run; it does not execute requests or change marketplace data.

## Execution status
All cases below are **NOT RUN** until executed against a local or staging environment. Record the build/commit, environment, tester, date, actual result, and evidence before changing a case to PASS or FAIL.

## Test data safety
- Use staging and synthetic accounts/products only.
- Never use real customer, seller, payment, or order data.
- Do not place real paid orders during automation.
- Keep secrets and tokens in environment variables; never commit them.
- Reset test data between destructive scenarios.

## Regression cases

| ID | Area | Scenario | Expected result | Priority |
|---|---|---|---|---|
| AUTH-001 | Authentication | Login with valid test credentials | Authenticated session/token is issued | Critical |
| AUTH-002 | Authentication | Login with invalid password | Request is rejected without disclosing which field was wrong | High |
| AUTH-003 | Authentication | Access protected route without credentials | 401/403; protected data is not returned | Critical |
| SELLER-001 | Seller | Submit valid seller application | Application is created in pending state | High |
| SELLER-002 | Seller | Submit malformed email/phone | Validation error; no record created | High |
| SELLER-003 | Seller | Seller A requests Seller B resource | Access denied | Critical |
| PRODUCT-001 | Product | Read active product catalogue | Only public/active products are returned | High |
| PRODUCT-002 | Product | Submit negative or non-numeric price | Validation error; product is not saved | Critical |
| PRODUCT-003 | Product | Submit negative stock | Validation error; stock is unchanged | High |
| CART-001 | Cart | Add available product and valid quantity | Cart line and totals are correct | High |
| CART-002 | Cart | Set quantity to zero or above stock | Request is rejected; cart remains consistent | High |
| ORDER-001 | Order | Submit valid COD order using staging data | Order is created with expected initial status | Critical |
| ORDER-002 | Order | Request more than available stock | Request is rejected; stock is not decremented | Critical |
| ORDER-003 | Order | Tamper with client-supplied unit price | Server-calculated database price is used | Critical |
| ORDER-004 | Order | Check shipping at subtotal ₹1,999 | Shipping is free | High |
| ORDER-005 | Order | Check shipping at subtotal ₹1,998 | Shipping fee is ₹99 | High |
| SEC-001 | Security | Request admin endpoint without admin credentials | 401/403; no admin data exposed | Critical |
| SEC-002 | Security | Use invalid/expired admin credential | Request is rejected | Critical |
| SEC-003 | Security | Request another user's private resource | Access denied; no cross-account data leakage | Critical |

## Suggested run order
1. Install dependencies from the lockfile using the repository's documented package manager.
2. Run server unit tests: `npm test --workspace server`.
3. Run client production build: `npm run build --workspace client`.
4. Run client lint: `npm run lint --workspace client`.
5. Run API scenarios against staging with synthetic data.
6. Run browser end-to-end scenarios after API checks pass.
7. Attach logs/screenshots with secrets and personal data redacted.

## Result template
| ID | Status (NOT RUN/PASS/FAIL/BLOCKED) | Actual result | Evidence | Commit |
|---|---|---|---|---|
| AUTH-001 | NOT RUN | | | |

## Exit criteria
- No Critical or High failures remain open.
- Authentication and authorization checks pass.
- Inventory and order totals remain consistent after rejected requests.
- Build, lint, and server test commands complete successfully.
- A human reviewer checks staging evidence before merge or production deployment.
