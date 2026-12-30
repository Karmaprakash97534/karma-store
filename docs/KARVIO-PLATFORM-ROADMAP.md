# KARVIO Marketplace Platform Roadmap

Status: Approved scope; implementation and deployment are not yet verified.
Repository: Karmaprakash97534/karma-store

## Product goal
Extend the existing KARVIO marketplace rather than creating a separate website. Preserve the current customer storefront and existing React/Vite + Node.js/Express + MongoDB architecture, with the existing Angular admin portal where present. Implement incrementally and verify each release before deployment. Do not introduce a second frontend or duplicate backend.

## Workstreams

### 1. Customer storefront
- Responsive home page and navigation across all approved categories.
- Product listing and detail pages with real product data, image galleries, variants, stock status, ratings/reviews, and seller information.
- Search, sorting, category filters, price filters, brand filters, and pagination.
- Wishlist, cart, address book, checkout, order history, shipment tracking, cancellations, returns, and refunds.
- Accessible mobile, tablet, and desktop layouts.

### 2. Catalogue and categories
Include: fashion and accessories; electronics; mobile phones and laptops; computers and peripherals; IT and corporate/office supplies; stationery; housekeeping and cleaning supplies; industrial machinery and maintenance; automotive parts and accessories; construction and building materials; agriculture and gardening; healthcare and laboratory supplies subject to applicable licensing; education and school supplies; hotel and restaurant equipment; furniture and home; sports and fitness; toys and baby products; books; packaged grocery and daily essentials subject to FSSAI and other applicable requirements; logistics and warehouse supplies.
- Support category/subcategory hierarchy, attributes, variants, SKU, barcode, brand, GST/tax fields, and product status.
- Bulk CSV import with validation, preview, duplicate detection, error report, and rollback.
- Product count targets are goals only; never display a target as a live count.

### 3. Admin portal
- Overview KPIs: orders, GMV, net sales/revenue, average order value, refunds, active customers, active sellers, catalogue count, low-stock items, pending approvals, and fulfilment status.
- Catalogue moderation, category management, bulk imports, seller/customer management, order operations, returns/refunds, payment reconciliation, promotions, content, support tickets, reports, configuration, and audit logs.
- Define each KPI precisely; separate GMV from platform revenue and seller payouts.
- Show empty/loading/error states and only use live API-backed metrics. Never use fabricated sample values in production.

### 4. Seller portal
- Seller onboarding, KYC/GST review status, business profile, product listing, inventory, pricing, orders, shipping, returns, settlements, commissions, and performance reports.
- Enforce seller ownership boundaries at the API, not only in the UI.

### 5. B2B and corporate purchasing
- Business buyer profiles and GST details.
- Bulk quantity pricing, RFQ/quotation workflow, purchase orders, repeat orders, tax invoices, and account approval.
- Separate wholesale price rules from retail pricing and enforce permissions.

### 6. Payments and fulfilment
- Payment gateway integration using server-side verification, idempotency, webhook signature validation, reconciliation, refunds, and audit trails.
- COD where enabled, shipping rates, shipment labels, tracking, delivery status, cancellations, and returns.
- Never store card details or trust client-submitted payment success.

### 7. AI capabilities
- Shopping assistant, product recommendations, semantic search, listing-description assistance, support response suggestions, inventory/demand insights, and AI-assisted QA.
- Keep AI suggestions reviewable; do not let AI approve sellers, issue refunds, or change money-sensitive records without authorized human action.
- Protect customer data and provide fallback behavior when AI services are unavailable.

### 8. Security, privacy, and reliability
- Role-based access control for platform admins, operations staff, sellers, and business buyers.
- Secure authentication, session expiry, password reset, MFA where supported, input validation, rate limiting, CSRF/XSS/NoSQL-injection protections, secrets management, audit events, backups, and monitoring.
- Enforce authorization on every protected API route.
- Apply applicable Indian consumer, GST, privacy, food, and regulated-product requirements before enabling relevant categories.

### 9. Analytics and reporting
- Sales, GMV, platform revenue, commissions, refunds, seller settlements, inventory, category performance, conversion, and customer support reports.
- Date filters, export permissions, and clear timezone/currency handling.

## Delivery sequence

### Sprint 0 — Discovery and safety
- Inspect the actual repository structure, existing routes, data models, authentication, deployment configuration, and current production behavior.
- Record existing features and gaps. Preserve working functionality.
- Add baseline automated checks and a rollback plan.

### Sprint 1 — Admin foundations
- Verify admin authentication and RBAC.
- Build API-backed dashboard summary endpoints.
- Implement dashboard navigation and accurate loading/empty/error states.
- Add audit events for sensitive admin operations.

### Sprint 2 — Catalogue operations
- Category/subcategory management, product moderation, product attributes, image handling, and validated CSV import.
- Verify customer listing and detail pages consume the same catalogue API.

### Sprint 3 — Seller and B2B workflows
- Seller onboarding/KYC states, seller inventory and order views.
- Business buyer profiles, RFQ, quotation, and bulk pricing.

### Sprint 4 — Order, payment, and fulfilment hardening
- Payment verification, webhook handling, idempotency, reconciliation, refunds, shipping, and returns.

### Sprint 5 — Customer experience and AI
- Search/filter improvements, wishlist, reviews, recommendations, assistant, and AI-assisted operations.

### Sprint 6 — Production readiness
- Security review, accessibility, responsive testing, API/UI regression, performance checks, backup/restore test, monitoring, and staged deployment.

## Definition of done
A feature is complete only when:
1. Code is committed to the existing repository.
2. API authorization and validation are tested.
3. UI behavior is tested at mobile and desktop breakpoints.
4. Relevant automated tests pass and failures are documented.
5. No secrets or real customer data are exposed.
6. Preview deployment is verified before production promotion.
7. Production URL and release commit are recorded.

## Agile tracking
Track each work item as To Do, In Progress, Code Review, Testing, or Done. Link defects to the feature/story and record evidence. Do not report planned work as implemented, tested, or deployed.
