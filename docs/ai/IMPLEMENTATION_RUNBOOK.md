# KARVIO AI — Implementation Runbook

## Stage 0: Verify the base before coding
1. Fetch the current default branch and open PR list.
2. Inspect authentication middleware, product routes/models, order ownership checks, seller routes and API error conventions.
3. Confirm root and workspace scripts; run existing CI-equivalent checks where practical.
4. Review active authentication/security PR dependencies. Do not duplicate or assume unmerged work is present on the base branch.
5. Record the exact baseline commit and known failures.

## Stage 1: Establish the agent service boundary
1. Add a separate Python service under `services/agent-runtime` only after checking existing Python conventions.
2. Expose health/readiness and a versioned internal API.
3. Keep provider keys in server environment configuration; add placeholders only to example files.
4. Add a typed provider interface and deterministic mock provider for tests.
5. Add structured request IDs, error envelopes, deadlines and budgets.
6. Do not add database credentials or direct MongoDB access to the agent runtime.

## Stage 2: Add a narrow integration
1. Add an Express route behind existing authentication and a feature flag.
2. Forward verified actor/role context using a service-to-service credential.
3. Validate all request fields and cap input size.
4. Implement one read-only product-search tool that calls an existing authorized application API.
5. Validate tool output before it enters the model context.
6. Return source-grounded product IDs and fields; never let the model invent commerce facts.

## Stage 3: Test and evaluate
1. Unit-test schemas, provider adapter, tool authorization and error handling.
2. Integration-test authentication, tenant/owner isolation and timeout behavior.
3. Add golden scenarios for prompt injection, no-result queries, stale stock and provider outage.
4. Run existing React lint/build, backend tests, Angular build and relevant Java service tests.
5. Attach CI evidence to the PR; do not mark Done on code presence alone.

## Stage 4: Staged release
1. Deploy to a non-production environment with synthetic data.
2. Verify logs, metrics, quota, latency and fallback behavior.
3. Enable for internal testers only.
4. Review user feedback and evaluation failures.
5. Gradually expand behind feature flags with a documented rollback.

## Operational rollback
- Disable the AI feature flag first.
- Keep normal catalogue, cart and checkout APIs independent.
- Stop queued agent/QA jobs safely and preserve audit records.
- Revert only the AI service/integration changes if required; do not roll back unrelated commerce migrations.
- Rotate provider credentials if exposure is suspected and follow the incident runbook.
