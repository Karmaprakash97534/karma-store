# KARVIO — Multi-Vendor E-commerce Platform

KARVIO is an e-commerce marketplace project built as a practical, end-to-end full-stack application. The repository is currently named **`karma-store`**. It contains a React customer storefront, an Express + MongoDB API, and a separate Angular admin/seller portal.

> **Project status:** Core storefront, catalogue, COD order flow, seller workflows, and admin moderation/order-management foundations are implemented. This is an evolving portfolio project—not a claim that every marketplace capability or production security control is complete.

## Live project

- **Storefront:** [Open the deployed storefront](https://karma-store-rkr5.vercel.app/)
- **Backend health:** [Check API health](https://karma-store-api-9z8m.onrender.com/api/v1/health)
- **GitHub repository:** [Karmaprakash97534/karma-store](https://github.com/Karmaprakash97534/karma-store)

The deployed URLs may change as hosting is updated. A successful health response should report `success: true` and `database: connected`.

## Product capabilities

### Customer storefront — React
- Product catalogue with product search, filtering, and sorting.
- Product details, size selection, and stock-aware shopping flow.
- Shopping cart persisted in browser local storage.
- Cash on Delivery (COD) checkout and order creation.
- Backend Razorpay foundations: server-side order client, persisted payment attempts, monotonic payment states, and signed raw-body webhook processing. The customer-facing payment lifecycle is still under development and is not release-ready.
- Order tracking/status flow supported by the API.

### Seller workflows — Angular + API
- Seller application submission and admin review workflow.
- Seller activation and seller sign-in endpoints.
- Seller dashboard foundation for viewing, adding, editing, and archiving seller-owned products.
- Seller product ownership enforced by the backend API.

### Admin workflows — Angular + API
- Review seller-submitted catalogue items and publish/unpublish products.
- View customer orders and update order statuses.
- Admin APIs use short-lived signed Bearer JWT authentication. Configure strong admin credentials and JWT secrets before deployment.

### B2B business buying — React + Express + MongoDB
- Dedicated business catalogue at `/business` for products enabled for wholesale.
- Product-level wholesale price and minimum order quantity (MOQ), with GST rate and HSN metadata.
- Business quote requests capture buyer contact details, optional GSTIN, purchase-order reference, requested quantity and message.
- Multi-product company quotations are accepted at `POST /api/v1/quotes/bulk` (1–25 distinct wholesale-enabled products per request); each product line is stored as a quote record linked by a shared `quoteBatchId` and appears in the existing admin quotation queue.
- The bulk endpoint validates each product's current wholesale eligibility and MOQ on the server, applies a separate IP rate limit, and does not trust client-supplied prices. A customer-facing multi-product selection/cart interface is still pending.
- Admin quotation queue at `/admin/quotes`, protected by admin Bearer-token authentication.
- Quote status progression is enforced (`Pending` → `Contacted` → `Quoted` → `Accepted` or `Declined`), with an audit timeline for status changes.
- Quote requests are rate-limited; invalid GSTIN formats and oversized purchase-order references are rejected. GSTIN format validation is not a government GST registration lookup.
- Demo corporate catalogue entries are not supplier-verified and may have zero stock. Confirm supplier, price, GST, image rights and inventory before accepting orders.

### Payments and fulfilment
- Cash on Delivery is the currently supported customer checkout method.
- Razorpay work currently includes test-mode configuration guards, payment-state utilities, signature verification and webhook handling primitives with integration tests.
- The documented Razorpay stage is not yet a complete customer online-payment checkout: server-created provider orders and customer Checkout UI remain required before online payments can be enabled.
- A test-mode payment initiation API is now available at `POST /api/v1/payments/razorpay/orders`. It calculates the amount from database product prices, reserves stock transactionally, stores a payment attempt, requires an idempotency key and returns only public checkout parameters. The customer storefront does not yet call this endpoint; signature verification/captured-webhook confirmation and full customer UI remain required.
- A signed checkout verification endpoint is now available at `POST /api/v1/payments/razorpay/verify`. It validates the attempt, provider order ID, expiry and HMAC signature, records the payment ID, and leaves final paid confirmation to the signed captured-payment webhook. The webhook also checks that the payment ID matches any previously verified checkout callback.
- Keep live Razorpay credentials disabled until merchant onboarding, end-to-end test-mode verification, refund/reconciliation operations and production monitoring are complete.
- Shipping carrier integration and label/tracking automation must be configured and verified separately; do not assume a carrier integration is live.

## Technology stack

| Layer | Technologies |
|---|---|
| Customer storefront | React 19, Vite 8, React Router, Axios |
| Admin and seller portal | Angular 21, TypeScript, RxJS |
| Backend | Node.js, Express 5 |
| Database | MongoDB, Mongoose |
| Quality checks | Node.js built-in test runner, ESLint, Vite production build |
| Deployment configuration | Vercel (storefront), Render (API) |
| Architecture planning | AWS deployment design documented separately |

## High-level architecture

```mermaid
flowchart LR
  Customer[Customer] --> React[React + Vite Storefront]
  Staff[Admin / Seller] --> Angular[Angular Portal]
  React --> API[Express REST API]
  Angular --> API
  API --> DB[(MongoDB)]
  API --> Orders[Products, Sellers and Orders]
```

The React storefront and Angular portal are separate frontends that communicate with the same backend API. The AWS document describes a possible future deployment architecture; AWS services are **not represented as currently provisioned infrastructure**.

## Repository structure

```text
karma-store/
├── client/                 # React customer storefront
├── server/
│   └── src/
│       ├── middleware/     # API middleware
│       ├── models/         # MongoDB/Mongoose models
│       ├── routes/         # Product, order and seller APIs
│       └── utils/          # Shared utilities and tests
├── admin-angular/          # Angular admin and seller portal
├── docs/
│   ├── AWS_ARCHITECTURE.md # Proposed AWS architecture
│   └── SELLER_AUTH.md      # Seller authentication notes
├── DEPLOYMENT.md           # Vercel + Render deployment guide
├── render.yaml             # Render service blueprint
└── package.json            # npm workspaces and root scripts
```

## Run locally

### Prerequisites
- Node.js 20.19 or newer (use a version compatible with the installed Vite release)
- npm
- MongoDB local instance or MongoDB Atlas database

### 1. Install and configure

From the repository root:

```bash
npm install
```

Copy the environment templates and configure the values locally:
**Windows PowerShell**
```powershell
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
```

Set a valid `MONGODB_URI`, a strong unique `ADMIN_PASSWORD`, `ADMIN_JWT_SECRET`, and `SELLER_JWT_SECRET` in `server/.env`. Keep the JWT secrets separate and at least 32 bytes. Configure the client API URL in `client/.env` only if needed. Never commit real `.env` files or credentials.

### 2. Start the React app and API

```bash
npm run dev
```

- Storefront: usually `http://localhost:5173`
- API health: `http://localhost:5000/api/v1/health`
- Admin page in the React app (if enabled in the current client build): `http://localhost:5173/admin`

### 3. Seed demo products

After MongoDB is configured:

```bash
npm run seed
```

The seed script upserts demo products by slug. Review demo product details, stock, pricing, and image rights before using them commercially.

### 4. Build and quality checks

```bash
npm run build
npm run lint
npm test --workspace server
```


## Environment and security
- Never commit `.env` files or credentials. `.env.example` files contain placeholders only.
- Rotate any database password or admin password that was previously shared in an archive, screenshot, chat, or repository.
- Admin APIs use a short-lived (2-hour) signed Bearer JWT issued by `POST /api/v1/admin/login`. The Angular admin portal keeps this token in memory and clears it when the API reports an expired session.
- Set `ADMIN_PASSWORD` to a unique password of at least 12 characters and `ADMIN_JWT_SECRET` to a cryptographically random secret of at least 32 bytes. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` and store it only in Render environment variables or your local `.env`.
- Seller access uses `SELLER_JWT_SECRET`; keep it separate from `ADMIN_JWT_SECRET` and make it at least 32 bytes.
- Admin and seller login throttling uses atomic counters in MongoDB with a TTL index, so limits are shared across backend instances that use the same database. Successful authentication clears the corresponding IP counter. Add security-event audit logging, account-level protections, and MFA before handling high-value production operations.
- Production AI support throttling uses Upstash Redis REST with an atomic Lua counter. Configure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` as server-only Render environment variables before enabling `AI_SUPPORT_ENABLED=true`. If either value is missing or Redis is unavailable, the AI support endpoint fails closed with HTTP 503. Do not expose these values in Vite/client variables or commit them to source control. Local/non-production development may use the MongoDB-backed limiter.
- Configure production CORS to the exact deployed frontend origin.
- Use a dedicated least-privilege database user and backups.
- Razorpay server-side integration foundations are present, but customer checkout, provider reconciliation, refund recovery, sandbox end-to-end tests, and release gates are still being completed. COD remains the supported customer checkout method until those checks pass.
Build the Angular portal separately:


```bash
cd admin-angular
npm install
npm run build
```

These commands are documented project checks; run them in your environment to confirm the current checkout and dependencies.

## Deployment

- [Vercel + Render deployment guide](./DEPLOYMENT.md)
- [Seller authentication notes](./docs/SELLER_AUTH.md)
- [Proposed AWS architecture](./docs/AWS_ARCHITECTURE.md)

The current deployment guide covers the React storefront on Vercel and the Express API on Render. The Angular portal has its own build and would need a hosting target and environment configuration before being treated as a live deployed portal.

## Current limitations and next milestones

- COD is the currently supported customer checkout method. Razorpay server-side foundations and webhook handling have been merged, but the complete customer checkout, provider reconciliation, refund recovery, and sandbox end-to-end verification are not yet release-ready.
- Replace shared admin-password access with proper identity, role-based permissions, secure sessions/tokens, MFA where appropriate, rate limiting, and audit logs.
- Add production-grade customer and B2B buyer accounts, secure password recovery, and private buyer quotation history. Buyer activation requires a configured email/SMS delivery provider.
- Complete returns/refunds, shipping-provider integration, transactional notifications, seller payouts, and marketplace dispute workflows.
- Add end-to-end automated tests for critical customer, seller, and admin journeys.
- Move product media to controlled, licensed assets/object storage for production.

## Security notes

- Keep database credentials and admin secrets in hosting environment variables, never in source control.
- Use a least-privilege MongoDB database user and restrict network access.
- Configure CORS to the exact frontend origins.
- Do not accept real customer payments until the complete checkout lifecycle, provider reconciliation, refund/recovery handling, sandbox end-to-end tests, and operational controls are verified. Razorpay live mode remains disabled.
- Do not treat a green frontend build or API health check as proof that the complete purchase flow is production-ready.

## Author

**Prakash Vishwakarma**

- [GitHub](https://github.com/Karmaprakash97534)
- [LinkedIn](https://www.linkedin.com/in/prakash-vishwakarma-b01a891a0)
- [QA Portfolio](https://karmaprakash97534.github.io/prakash-qa-portfolio/)

---
Built as a hands-on full-stack marketplace and software-testing portfolio project.
