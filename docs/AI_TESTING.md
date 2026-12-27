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

## Use the planner from server code

```js
const { generateTestPlan } = require("./utils/aiTesting");

const plan = generateTestPlan({ module: "order", priority: "critical" });
```

The returned object contains test case IDs, descriptions, sample test data, expected results, priority and `status: "not-run"`. The `executionPerformed: false` field is intentional.

## Next integration steps

1. Add a protected admin-only API endpoint that exposes selected test plans.
2. Add an admin dashboard view to select a module and review generated cases.
3. Add isolated integration tests with a dedicated test database and mocked payment/provider services.
4. Add Playwright browser tests against a staging deployment, never against live customer orders.
5. Add an AI model only as an optional test-case suggestion layer; validate and sanitize model output before use.

Do not expose test execution or internal diagnostics to public seller/customer endpoints. Do not run destructive tests against production data.
