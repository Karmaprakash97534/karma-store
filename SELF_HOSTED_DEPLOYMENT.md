# KARVIO self-hosted VPS deployment

## Status and scope

This is the Docker-based deployment target for the existing KARVIO repository. It is designed for a single Linux VPS and a staged migration. It does **not** change the live Vercel/Render deployment or DNS.

The repository currently contains:
- React/Vite customer storefront.
- Angular admin/seller portal.
- Existing Express/Mongoose API that owns the current customer, seller, admin, catalogue and checkout flows.
- Four Java 21 / Spring Boot services: API Gateway, Identity, Order and Product.

The Java Identity, Order and Product services are migration foundations, not replacements for the current live marketplace flows. The gateway configuration defines a Java Product Service route, but this VPS Compose configuration deliberately overrides its product-service upstream to the legacy Node API, so **all existing customer API paths remain on the legacy Node API** during initial staging. The Java services remain internal-only; do not expose them or switch customer traffic to them until their data has been migrated and their API contracts, security and end-to-end behavior have been verified.

MongoDB runs as a single-node replica set because the existing Node checkout uses MongoDB transactions. Each application gets its own database and least-privilege user. The Java service databases start empty; do not assume legacy customer/product/order records have been migrated into them.

## 1. VPS sizing and network

Suggested starting size for this combined stack: 4 vCPU, 16 GB RAM, and 160 GB SSD/NVMe. This is a planning baseline, not a measured capacity guarantee. Monitor memory, disk, CPU, database latency and traffic, then resize from real measurements.

Use a supported Ubuntu LTS release. Configure:
- SSH key authentication; disable password SSH and root SSH login.
- Firewall: allow inbound TCP 22 only from your trusted admin IP, and TCP 80/443 publicly.
- Do not publish MongoDB, the Node API, Java services, API Gateway, or admin container ports to the public host.
- Apply security updates, use a non-root deploy account, and keep backups off the VPS.
- Point a staging subdomain A/AAAA record to the VPS before starting Caddy. Keep the current production DNS unchanged.

## 2. Prepare secrets and MongoDB keyfile

On the VPS, clone the approved deployment branch and create a private environment file:

```bash
git clone https://github.com/Karmaprakash97534/karma-store.git
cd karma-store
git checkout infra/self-hosted-vps-docker
cp infra/env.production.example .env
chmod 600 .env
```

Generate the MongoDB replica-set keyfile. The Mongo image's mongodb user uses UID/GID 999:

```bash
mkdir -p infra/mongo
openssl rand -base64 756 > infra/mongo/replica.key
sudo chown 999:999 infra/mongo/replica.key
sudo chmod 400 infra/mongo/replica.key
```

Edit `.env` on the VPS. Use unique random hexadecimal values for every database password and service secret; hexadecimal values avoid URI-encoding problems in MongoDB connection strings. Generate values with `openssl rand -hex 32`. Never commit `.env`, the replica keyfile, database dumps, or credentials. Do not send secrets in chat or issue comments.

## 3. Validate and build without touching production

```bash
docker compose -f compose.production.yaml config --quiet
docker compose -f compose.production.yaml build
docker compose -f compose.production.yaml up -d
docker compose -f compose.production.yaml ps
```

The `edge` Caddy container obtains and renews HTTPS certificates automatically once the staging hostname resolves to this VPS and ports 80/443 are reachable.

Useful checks:

```bash
curl -fsS https://$PUBLIC_HOSTNAME/api/v1/health
curl -fsS https://$PUBLIC_HOSTNAME/api/v1/products
```

Open `https://$PUBLIC_HOSTNAME/` for the customer storefront and `https://$PUBLIC_HOSTNAME/staff/` for the Angular staff portal. Verify admin/seller workflows with test accounts only. The Java Identity and Order services are internal-only and are not connected to the public gateway in this stage.

## 4. Data migration — mandatory before production cutover

The current production MongoDB URI is held in the existing hosting environment and is not available to this repository audit. No database contents have been copied or changed by this PR.

1. Identify the exact source database, MongoDB version, collection sizes, indexes, TTL indexes, and current backup policy.
2. Take a consistent source backup with MongoDB Database Tools from a secure machine. Encrypt it before moving it.
3. Restore the backup into the isolated VPS staging database and verify collection counts, indexes, representative documents, and application-level reads.
4. Keep the existing database as the source of truth until the migration window. Do not run both production APIs with independent writable copies.
5. The API now has a global `BUSINESS_WRITE_FREEZE=true` switch mounted after the raw-body Razorpay webhook and before the business routers. It rejects all API `POST`, `PUT`, `PATCH` and `DELETE` requests with HTTP 503 while allowing GET/HEAD reads and health checks. This intentionally also blocks POST-based admin/seller login and seller activation during the freeze.
6. Set `BUSINESS_WRITE_FREEZE=true` on every legacy API instance and restart/redeploy all instances; verify the setting is active on every replica before taking the final database dump. Keep the separately mounted signed Razorpay webhook online and test a signed event in staging. `CHECKOUT_MAINTENANCE_MODE` remains a narrower checkout-only switch and is not a substitute for the global freeze. Then restore the source dump into the VPS database, verify counts and critical records, and run smoke tests.
7. Keep Java Identity/Order/Product databases separate. Their migration is a separate project with schema mapping, duplicate handling, backfill and reconciliation; do not copy legacy documents blindly into them.

Use `mongodump` and `mongorestore` from MongoDB Database Tools. Restore only into a new empty staging database during rehearsal. Never use a destructive restore flag against the live source.

## 5. Backup and recovery

- Take daily encrypted database backups and retain a tested rotation (for example, 7 daily and 4 weekly copies).
- Copy backups off the VPS; a backup stored only on the same disk is not disaster recovery.
- Back up the MongoDB data, the `.env` secrets through an approved secret backup process, and the Caddy data volume/certificate state.
- Test a restore into a separate temporary database at least once before cutover and periodically afterwards.
- Monitor free disk space and alert before the Mongo volume or backup destination fills.

## 6. Verification gate

Do not switch the production domain until all checks below pass on the staging hostname:

- Compose configuration is valid and all containers stay healthy after restart.
- HTTPS certificate is valid and renewals are configured.
- Storefront routes and static assets load on desktop and mobile.
- Product list, search, filters and product detail return the expected production-like catalogue data.
- Customer registration/login/recovery, seller application/login, admin login and authorization are verified with test accounts.
- COD checkout, stock reservation, order creation, order tracking and admin status changes are tested end to end.
- Razorpay stays in test mode until credentials, signature verification, webhook idempotency, payment-state reconciliation and refund handling pass dedicated tests.
- CORS, forwarded client IP/rate limits, secure headers, secret isolation and non-public database/service ports are checked.
- Database backup and restore are demonstrated; restart/recovery and disk monitoring are tested.
- Load and failure tests confirm the selected VPS size is adequate.

A successful Docker build or `/health` response alone is not production readiness.

## 7. Cutover and rollback

1. Lower DNS TTL ahead of the approved maintenance window.
2. Confirm the staging stack, backup, restore rehearsal, write-freeze procedure and rollback owner.
3. Freeze writes on the current system; take and restore the final database backup; verify counts and a test order.
4. Obtain explicit owner approval before changing the production DNS A/AAAA records to the VPS.
5. Monitor API errors, order creation, payment webhooks, database connections, latency and disk for at least 24–48 hours.
6. Keep Vercel and Render deployments available during the observation period. Do not delete or disconnect them.

Rollback is not simply a DNS flip after new orders have been accepted: that could hide orders written only to the VPS database. If rollback is required after writes resume, first freeze writes and reconcile/reverse-sync every new order, payment and customer change to the old database, then point DNS back. If data reconciliation cannot be guaranteed, put the store into maintenance/read-only mode rather than risk losing orders.

## 8. Current blockers / next engineering tasks

- Exercise the global `BUSINESS_WRITE_FREEZE` in staging across customer, seller and admin mutation routes; prove GET/HEAD reads and signed Razorpay webhook processing remain available, and explicitly test payment reconciliation.
- Verify Docker builds and Compose startup in CI, including Mongo replica-set initialization and all Java service health endpoints.
- Reconcile the current Vercel/Render environment variables and source MongoDB version without exposing secrets.
- Perform a real staging backup/restore and full customer/seller/admin E2E run.
- Complete Java Identity, Order and Product service contract/security/data migrations before routing any corresponding live traffic to them.

**Production cutover remains pending** until the VPS is provisioned, staging checks pass, database migration is rehearsed, and you approve the DNS change.
