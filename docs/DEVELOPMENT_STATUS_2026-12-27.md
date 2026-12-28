# KARVIO Development Status — 27 December 2026

This document records the repository and pull-request status checked on 27 December 2026. It distinguishes code proposed in open pull requests from code already present on `main` and from features deployed to production.

## Architecture observed on `main`

- Customer storefront: React 19 + Vite.
- Backend API: Node.js + Express 5.
- Database: MongoDB + Mongoose.
- Admin/seller portal: Angular 21 + TypeScript.
- Hosting documented by the project: Vercel storefront and Render API.

## Important status rule

An open pull request is proposed code, not a production feature. Do not describe an item below as merged or deployed until GitHub confirms the merge and the relevant production deployment has been tested.

## Open workstreams checked on 27 December 2026

| Area | Pull request | Status / dependency |
|---|---:|---|
| Seller activation and authentication hardening | #58–#63 | Open. PR #63 reports a passing CI run for its latest head, but this stack is not merged. |
| Seller portal | #64 | Open; based on #63. |
| Admin seller-application review | #65 | Open; stacked on #64. |
| Product moderation and approval | #66 | Open; stacked on #65. |
| Seller-wise order allocation and fulfillment | #67 | Open draft; depends on #64–#66 and explicitly requests that those changes be merged in sequence first. |
| 500-item demo catalogue guardrails | #55 | Open; tests catalogue uniqueness and keeps demo stock at zero. |
| Catalogue pagination | #57 | Open; CI for the latest branch head was not yet reported in its PR description. |
| Checkout input validation | #56 | Open; no production deployment. |
| AI shopping assistant | #54 | Open draft; requires a configured AI Gateway key and budget controls before activation. |
| Premium storefront styling and 500-item generator | #51 | Open draft; generated catalogue is demo data, not verified supplier inventory. |

## 500-item catalogue safety

The catalogue generator described in PR #51 creates 500 demo variants from 100 templates. PR #55 adds guardrail tests. The PR description states that new demo listings have stock set to zero, some variants reuse template images, and supplier details and image rights need verification. Do not run a production seed or enable these listings for sale until supplier, price, stock, fulfilment, and image rights are verified.

## Security and deployment notes

- The current `main` README describes login throttling as process-local. Shared MongoDB-backed throttling is proposed in open PRs #59 and #62; do not claim that migration is live until merged and deployed.
- PR #63 describes separate admin and seller JWT secrets, atomic activation, and MongoDB-backed limits in its proposed changes. These are not production guarantees while the PR remains open.
- PR descriptions report Vercel preview build-rate limits. This is a hosting quota issue and is not, by itself, proof of an application build failure.
- PR #52 requires MongoDB transactions and therefore a replica-set or sharded deployment for its order/inventory atomicity behavior.
- The documented checkout currently supports Cash on Delivery; an online payment gateway and verified webhook flow are not yet documented as implemented.

## Recommended integration sequence

1. Review and merge the seller-security foundation in dependency order (#58–#63), resolving conflicts and confirming CI.
2. Integrate #64, then #65, then #66, retargeting each stacked branch as required.
3. Integrate #67 only after its seller portal and moderation dependencies are in `main`.
4. Independently review #55, #56, and #57; merge only after their tests and branch targets are current.
5. Review #51 and verify the demo catalogue remains unavailable for purchase with zero stock.
6. Review #54 separately; configure AI credentials and usage budgets only when ready to enable it.
7. Deploy to preview first, test customer/seller/admin journeys, then promote to production with a rollback plan.

## Production verification checklist

- [ ] API health returns success and MongoDB reports connected.
- [ ] Storefront loads products from the production API.
- [ ] Seller application, admin approval, one-time activation, login, and logout work.
- [ ] Seller can only view and modify their own products and orders.
- [ ] Unapproved products are not visible in the public catalogue.
- [ ] Checkout validates customer input and calculates prices from trusted server-side product data.
- [ ] Stock reservation, cancellation, and restoration are tested against the actual MongoDB deployment topology.
- [ ] COD order creation and tracking work end to end.
- [ ] No demo listing is saleable until supplier stock and fulfilment are verified.
- [ ] Production deployment and mobile browser QA are completed.

Last reviewed: 27 December 2026. Re-check pull request and deployment state before acting on this plan.

## Follow-up verification (2026-12-27)

- PR #62 seller MongoDB rate-limit constants syntax was corrected in commit `50c69d12f821ead14b5374876b5ab51b55561f63`; its GitHub Actions run #309 completed successfully. The run built the React storefront and Angular admin portal, ran backend utility tests, and checked backend JavaScript syntax.
- PR #63 seller activation guard/integration test workflow run #292 completed successfully. It initialized a MongoDB 7 service, built both frontends, and ran backend utility plus MongoDB integration tests. PR #63 remains open and is not deployed.
- PR #62 is stacked on PR #61, which is stacked on PR #60; PR #60 itself targets the single-use activation branch from PR #58. Preserve this dependency order during review and integration.
- PR #63 is a separate test-focused branch based on `main` and contains overlapping seller security/test coverage. Compare its final integration state against the stacked PRs before merging to avoid duplicate or conflicting changes.
- PR #66 is based on PR #65, which follows PR #64; PR #67 is based on PR #66. The intended seller UI/admin/moderation/order integration order remains #64 → #65 → #66 → #67.
- PR #57 pagination and PR #55 500-catalogue guardrails are still open; verify their latest head CI before integration. The 500 demo listings must remain non-saleable (stock zero) until supplier inventory, prices, specifications, and image rights are verified.

No feature PR was merged and no production deployment or production data change was performed during this follow-up.
