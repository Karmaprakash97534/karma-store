# KARVIO — AWS and DSA Application Integration

## Purpose

Introduce AWS capabilities and practical Data Structures & Algorithms into KARVIO incrementally without disrupting the current Vercel + Render production deployment. This is an implementation plan; it does not claim AWS resources are provisioned or the application has migrated.

## Current application boundary
- React/Vite customer storefront
- Express 5 + MongoDB/Mongoose API
- Angular admin and seller portal
- Existing deployment remains Vercel + Render until an AWS cutover is explicitly verified

## AWS service integration map

| Application capability | AWS service | Intended implementation | Release gate |
|---|---|---|---|
| Product image upload | S3 | Private bucket; API issues short-lived pre-signed upload URLs; validate MIME type, size and ownership | Upload/download tests; public access blocked |
| Product image delivery | CloudFront | CDN in front of S3 using Origin Access Control | Cache headers, invalidation and access tests |
| API hosting | ECS Fargate + ALB | Containerized Express API; health checks; rolling deployments | Staging smoke, rollback and load tests |
| Background order jobs | SQS + Lambda or ECS worker | Durable outbox/job record; retry with backoff; dead-letter queue; idempotent consumer | Duplicate delivery and failure-recovery tests |
| Transactional email | SES | Order/account email after domain verification | Sandbox exit and delivery monitoring |
| Secrets | Secrets Manager | Runtime injection of MongoDB/payment/JWT secrets; least-privilege task role | No secrets in source, images or browser bundle |
| Observability | CloudWatch | Structured logs, metrics, alarms and dashboards | Alert test and PII-safe logging review |
| Edge protection | AWS WAF | Managed protections and narrowly scoped rate rules | False-positive review before enforcement |
| Cache | ElastiCache Redis | Hot catalogue/search cache and shared rate-limit state where needed | TTL, invalidation, stale-data and cost tests |

**Cost control:** Choose one AWS region and create a monthly AWS Budget and billing alerts before provisioning. Start with the smallest suitable capacity. Never commit credentials or environment files.

## DSA features for real marketplace workflows

### 1. Trie — product autocomplete
- Build prefix suggestions from normalized product names and searchable aliases.
- Return a bounded number of suggestions; filter candidates by publication and availability.
- Update/rebuild the index when products are published, renamed or unpublished.
- Complexity: O(total characters) to build; O(prefix length + returned matches) per lookup.
- Acceptance: case-insensitive prefixes, duplicate handling, unpublished-product exclusion, bounded results and tests for empty input.

### 2. HashMap / Set — cart and catalogue lookup
- Use a Map keyed by product/variant ID to merge duplicate cart lines and provide O(1)-average lookups.
- Revalidate price, stock, seller and quantity on the server at checkout; never trust client totals.
- Acceptance: duplicate lines consolidate, invalid quantities reject, stale stock is handled safely.

### 3. Min-heap — top deals and popular products
- Maintain only the best K candidates instead of sorting the full catalogue for every request.
- Ranking inputs must be explicit and explainable; never fabricate ratings or popularity.
- Complexity: O(N log K) time and O(K) extra space.
- Acceptance: deterministic tie-breaking, unavailable products excluded, pagination and ranking tests.

### 4. LRU cache — hot catalogue queries
- Bound memory and cache only safe, non-personalized catalogue results.
- Invalidate or version keys when product price, stock, publication state or category changes.
- Use in-process LRU locally; use Redis/ElastiCache only when multiple API instances need shared cache state.
- Acceptance: eviction order, TTL, invalidation and stale-price prevention tests.

The feature branch now contains a bounded `LruCache` utility in `server/src/utils/lruCache.js`, with configurable maximum entries and TTL, recency refresh on reads/overwrites, and explicit delete/clear operations. Unit coverage is in `server/src/utils/lruCache.test.js`. This utility is not wired into live catalogue responses yet; integration remains gated on cache-key design and write-path invalidation tests.

### 5. Queue — asynchronous order processing
- Persist an order event/outbox record before acknowledging the order request.
- Deliver jobs through SQS; consumers must be idempotent because delivery can repeat.
- Configure retry/backoff, visibility timeout, DLQ, alarms and replay procedure.
- Acceptance: duplicate events do not duplicate email/fulfilment; transient failures retry; poison messages reach DLQ.

## Suggested delivery sequence
1. Sprint A — DSA foundations: add isolated, tested Trie, bounded top-K heap, LRU cache and cart Map utilities; integrate autocomplete and ranking behind feature flags.
2. Sprint B — AWS image pipeline: S3 private bucket, pre-signed upload API and CloudFront delivery in staging.
3. Sprint C — asynchronous jobs: outbox + SQS worker + DLQ; keep synchronous order creation authoritative.
4. Sprint D — observability and secrets: CloudWatch dashboards/alarms, Secrets Manager and least-privilege IAM.
5. Sprint E — container staging: ECS Fargate + ALB, staging traffic and performance/security tests.
6. Production cutover only after payment webhooks, CORS, database connectivity, backups, monitoring, rollback and cost limits are verified.

## Definition of done
- Existing storefront, admin, seller and COD workflows pass regression tests.
- DSA utilities have unit tests and real API/UI integration tests.
- AWS staging resources are provisioned in the owner's AWS account with least-privilege access.
- No AWS secrets are exposed to the browser or committed to Git.
- Queue consumers are idempotent and have DLQ/replay coverage.
- Cost budgets, alarms, backups and rollback are documented.
- Production migration is reported only after live health checks and end-to-end verification.


### S3 product-image upload implementation

The feature branch includes authenticated upload-URL endpoints for both administrators (`POST /api/v1/products/admin/image-upload-url`) and sellers (`POST /api/v1/sellers/me/image-upload-url`). The Angular seller workspace includes a file picker that requests a seller-scoped upload policy, uploads the file directly to S3, and fills the product image URL only after S3 confirms success.

Request JSON:
```json
{
  "contentType": "image/webp",
  "fileName": "desk-organizer.webp",
  "sizeBytes": 245760
}
```

The endpoint uses Node.js crypto to create an AWS Signature Version 4 presigned POST policy (no AWS SDK runtime dependency), and returns a 5-minute S3 POST URL, required form fields, an object key and the corresponding CloudFront image URL. Credentials are resolved from runtime AWS environment credentials or the ECS task-role credential endpoint. The browser must submit a multipart/form-data POST to the returned `uploadUrl`, append every returned `fields` entry, then append the image file under the `file` field. Save/use `imageUrl` only after S3 confirms a successful upload.

Security properties in code:
- Admin JWT or seller JWT required, depending on the endpoint. Seller uploads are scoped to the authenticated seller session; the API never accepts AWS credentials from the browser.
- JPEG, PNG, WebP and AVIF only; SVG and arbitrary MIME types rejected.
- 5 MB maximum enforced by the S3 POST policy, not just a client-side check.
- Random object keys; private bucket origin; 5-minute policy expiry.
- No AWS access keys accepted from request bodies or exposed to browser code.

Required server environment variables: `AWS_REGION`, `AWS_S3_PRODUCT_BUCKET`, and `AWS_CLOUDFRONT_URL`. In AWS production, use an ECS task role with only the necessary `s3:PutObject` permission for the product-image prefix; the service uses the ECS task-role credential endpoint when explicit runtime credentials are not supplied. Configure the bucket with Block Public Access enabled and CloudFront Origin Access Control. Configure S3 CORS for the exact storefront/admin origins and POST method. Do not configure public bucket ACLs.

This endpoint is not operational until the bucket, CloudFront distribution, IAM task role, CORS and environment variables are provisioned and verified in an AWS staging account.

## Status

## Implementation progress (feature branch)

- Existing product-name Trie autocomplete is already implemented in `server/src/utils/productSearch.js` and exposed through `GET /api/v1/products/suggestions`.
- A bounded Min-Heap selector is implemented in `server/src/utils/productDiscovery.js` and used by `GET /api/v1/products/discovery/new-arrivals?limit=8` to return active, approved, in-stock products ordered by newest creation date.
- Unit tests are in `server/src/utils/productDiscovery.test.js`; they are included by the server test script (`src/utils/*.test.js`). Automated workflow runs have not yet appeared for this branch, so passing CI is not claimed.
- HashMap cart consolidation, LRU cache integration, AWS provisioning and SQS order processing remain future work.

Implementation is on the feature branch only. CI workflow run #1090 is running for the seller upload endpoint and Angular integration. AWS provisioning, live S3 CORS/upload verification, production migration and remaining runtime DSA integration remain pending.