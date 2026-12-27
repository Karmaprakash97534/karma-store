# KARVIO AI-assisted testing foundation

This change adds an explainable test-plan generator for marketplace QA. It is a planning utility only: it does not call live APIs, mutate MongoDB records, execute browser actions, or claim that a test passed.

## Supported modules

- `product`: product fields, stock, image URL and catalogue visibility
- `seller`: application validation, duplicate applications and seller authorization scenarios
- `cart`: quantity, stock and cart update scenarios
- `order`: COD checkout, address validation, stock safety and server-side price calculation
- `security`: protected endpoints, token validation, CORS and private application data

## Run the tests

From the repository root:

```bash
npm test --workspace server
```

The server workspace test script uses Node's built-in test runner and discovers `server/src/utils/*.test.js`.

## Admin API

All endpoints below require an admin Bearer token from `POST /api/v1/admin/login`.

- `GET /api/v1/ai-testing/modules` — list supported modules.
- `POST /api/v1/ai-testing/plans` — generate a plan.

Example request body:

```json
{
  "module": "order",
  "priority": "critical",
  "limit": 20
}
```

The admin page includes an AI-assisted Testing panel after successful login. Select a module and choose **Generate Test Plan** to review scenarios. The dashboard labels all scenarios as **Not run**.

## Use the planner from server code

```js
const { generateTestPlan } = require("./utils/aiTesting");

const plan = generateTestPlan({ module: "order", priority: "critical" });
```

The returned object contains test case IDs, descriptions, sample test data, expected results, priority and `status: "not-run"`. The `executionPerformed: false` field is intentional.

## Next integration steps

1. Add isolated API integration tests with a dedicated test database and mocked payment/provider services.
2. Add Playwright browser tests against a staging deployment, never against live customer orders.
3. Add optional AI-generated scenario suggestions only after validating and sanitizing model output.
4. Persist approved test runs and results separately from customer orders.

Do not expose test execution or internal diagnostics to public seller/customer endpoints. Do not run destructive tests against production data.

## Checkout and stock safety coverage

- Checkout input validation rejects malformed product IDs, invalid sizes/quantities, empty carts, oversized carts, and aggregated quantities beyond JavaScript's safe integer range.
- Price and shipping calculations use server-loaded product prices; client-submitted prices are not trusted by the order route.
- Unit tests simulate conditional atomic updates, competing reservations, and rollback using an in-memory stock simulator.
- Optional real-MongoDB integration tests live in `server/src/utils/stockReservation.mongo.test.js`. They verify rollback after a later product is unavailable and competing conditional updates against an actual MongoDB instance.
- To run those tests, set `MONGO_TEST_URI` to a dedicated database whose name contains `test`, for example `mongodb://127.0.0.1:27017/karvio_stock_test`. Never use the production connection string. The tests are skipped when `MONGO_TEST_URI` is not set, including normal CI runs.
- PowerShell example: `$env:MONGO_TEST_URI="mongodb://127.0.0.1:27017/karvio_stock_test"; npm test --workspace server; Remove-Item Env:MONGO_TEST_URI`.
- The current multi-product reservation flow uses compensating stock updates, not a MongoDB transaction. If a database/network failure occurs during rollback itself, stock reconciliation may require operational review. Replica-set-backed transaction coverage remains a separate hardening step.
