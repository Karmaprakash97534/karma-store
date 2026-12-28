# KARVIO Ollama local AI integration

## Overview
The admin-only AI testing API can optionally ask a local Ollama instance for reviewable QA test suggestions. The existing deterministic test planner remains available when Ollama is stopped.

## Local setup
1. Install Ollama from https://ollama.com/download.
2. Start Ollama on the same machine as the KARVIO API server. A Render-hosted API cannot connect to Ollama running only on your personal Windows PC; for local development, run both the Express API and Ollama on that PC.
3. Pull a model: `ollama pull llama3.2`.
4. Copy `server/.env.example` to `server/.env` and configure:
   - `OLLAMA_BASE_URL=http://127.0.0.1:11434`
   - `OLLAMA_MODEL=llama3.2`
   - `OLLAMA_TIMEOUT_MS=60000`
5. Start the API with `npm run dev --workspace server`.

The API intentionally accepts only loopback Ollama URLs. Do not expose Ollama's port to the public internet. The local model runs on the API host, not on the customer's browser.

## Admin endpoints
All routes require the existing admin Bearer token:
- `GET /api/v1/ai-testing/ollama/status` — check local Ollama reachability and whether the configured model is installed.
- `POST /api/v1/ai-testing/ollama/test-suggestions` — generate up to 10 reviewable suggestions.

Example request:
```json
{ "module": "order", "requirement": "Verify checkout rejects an order when requested quantity exceeds available stock." }
```

AI results are labelled `not-run`, validated and length-limited. They are suggestions only: no browser, API, database, payment, order, or inventory actions are executed. Do not send customer personal data, credentials, payment data, or production records in prompts.

## Deployment boundary
A hosted Render API cannot reach Ollama running on a developer's laptop at 127.0.0.1. This integration therefore works when the API and Ollama run on the same local machine. For a hosted environment, use a separately secured private inference deployment and a reviewed network/authentication design; do not simply expose port 11434 publicly.

## Validation
Run:
```bash
npm test --workspace server
```
