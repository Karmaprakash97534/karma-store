# KARVIO — AWS Cloud Architecture

This is the implementation plan for moving KARVIO from its current Vercel + Render deployment to AWS in controlled stages. AWS resources are **not provisioned yet**; provisioning requires an AWS account, region choice, budget approval, and credentials configured securely by the project owner.

## Target architecture

- **Amazon S3** — private product-image origin with uploads through short-lived pre-signed URLs.
- **Amazon CloudFront** — CDN for public product images and static assets; use origin access control for the S3 bucket.
- **Amazon ECS on AWS Fargate** — containerized Express API behind an Application Load Balancer.
- **Amazon SQS + AWS Lambda** — asynchronous order confirmation, email jobs, and retryable background work. Persist an outbox/job record before acknowledging work.
- **Amazon SES** — transactional order and account emails after domain verification.
- **AWS Secrets Manager** — MongoDB URI, payment credentials, and signing secrets; never expose secrets in Vite/browser variables.
- **Amazon CloudWatch** — application logs, metrics, alarms, and dashboards.
- **AWS IAM** — least-privilege task roles; no long-lived access keys in source control.
- **AWS WAF** — optional edge/API protection once traffic and rules are understood.

## DSA implementation roadmap

1. **Trie autocomplete** — prefix suggestions for product names (first DSA milestone).
2. **HashMap/Set** — deduplicate cart lines and perform constant-time cart item lookups.
3. **Heap** — rank top deals and popular products without sorting the entire catalogue on every request.
4. **Queue** — process order events asynchronously through SQS.
5. **LRU cache** — cache hot catalogue/search results with bounded memory and explicit invalidation.

## Safe rollout

1. Keep the existing live deployment working while AWS resources are prepared.
2. Add image storage and a staging API first; test uploads, permissions, and CDN delivery.
3. Deploy the API to ECS Fargate and run health, checkout, and load tests.
4. Move traffic gradually only after database, payment webhook, CORS, secrets, and rollback checks pass.
5. Remove old hosting only after a verified production cutover.

## Cost and security notes

AWS charges vary by region, traffic, storage, data transfer, and service configuration. Set an AWS Budget and billing alerts before provisioning. Do not commit credentials, environment files, payment secrets, or customer data. Start with the smallest suitable resources and scale from measured usage.
