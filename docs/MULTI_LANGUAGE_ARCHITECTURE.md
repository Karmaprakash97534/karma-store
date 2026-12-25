# KARVIO multi-language architecture

## Goal
Introduce the requested languages as independently deployable modules with clear ownership. The existing React/Vite storefront, Angular admin portal, Express API and MongoDB remain the system of record while new services are introduced behind versioned internal APIs. Do not split working features until a replacement passes contract, integration and rollback tests.

## Language ownership

| Language | Planned module | Responsibility | Status |
|---|---|---|---|
| Java | catalog/order services (Spring Boot) | transactional order lifecycle, catalog rules | planned |
| Python | recommendation service (FastAPI) | explainable product ranking and later ML | foundation added |
| JavaScript | existing Express API | compatibility API and orchestration during migration | existing |
| TypeScript | Angular admin + future typed frontend/API contracts | admin portal and shared contracts | existing/planned |
| C | optional image/format processing library | only if profiling proves a native hot path | deferred |
| C++ | optional search/ranking acceleration | only after measured performance need | deferred |
| C# | seller finance/reporting service (.NET) | seller statements and reconciliation | planned |
| Go | event/notification worker | concurrent background jobs | validation-only foundation added |
| Ruby | internal merchandising workflow tool | campaign and content operations | validation library added |
| Perl | legacy data-import/cleanup scripts | one-off migration compatibility, not a new public API | JSONL normalizer added; no DB writes |
| Kotlin | Android customer app | native mobile shopping client | platform-independent shopping core added; Android UI pending |

## Platform components
- Web: React + Vite; admin/seller: Angular + TypeScript.
- Edge/API: existing Express API initially; introduce gateway/routing only when multiple services are deployed.
- Persistence: MongoDB remains current product/order store; PostgreSQL is the target for transactional finance/order records after a migration plan; Redis is a cache, never the sole source of truth.
- AI: Python recommendation service initially receives a bounded product list from a trusted backend. It does not connect directly to production databases.
- Cloud: current Vercel + Render deployment remains unchanged. AWS is a later deployment target, not assumed provisioned.
- Quality: unit, contract, integration, security and end-to-end tests in CI.

## Integration and safety rules
1. Every service owns its data and exposes a versioned HTTP API or documented event contract.
2. Never share database credentials across services; use least-privilege credentials and secrets in hosting environment variables.
3. Never accept prices, discounts, stock or payment status from an untrusted client as authoritative.
4. Do not route checkout or payments through experimental services.
5. Add one service at a time; observe logs/latency/errors, test rollback, then consider traffic migration.
6. C, C++, Ruby and Perl are not forced into customer request paths. They are introduced only for a concrete, tested requirement.
7. No live deployment or production database migration is performed by this repository change.

## Delivery sequence
1. Add and test the Python recommendation foundation.
2. Add Java Spring Boot catalog/order service with API contract tests.
3. Define TypeScript OpenAPI client contracts and gateway routing.
4. Add Go background worker foundation (validation-only; queue integration pending) and C# seller-reporting module.
5. Add Kotlin Android client UI, secure authentication and API integration (shopping-core foundation added).
6. Add further Ruby merchandising and Perl import capabilities only where justified (initial validation/normalization utilities added).
7. Evaluate C/C++ native modules only with profiling evidence.
8. Move workloads to AWS only after cost, security, backup and rollback plans are reviewed.
