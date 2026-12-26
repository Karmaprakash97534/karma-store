# KARVIO AI Shopping Assistant

The storefront includes an optional catalogue-aware shopping assistant. The Express backend sends a limited snapshot of active catalogue fields to Vercel AI Gateway; the browser never receives the Gateway credential.

## Enable the assistant

In the Render service that runs the KARVIO API, add:

- `AI_GATEWAY_API_KEY`: create a Vercel AI Gateway key and add it as a secret environment variable.
- `AI_GATEWAY_MODEL` (optional): model identifier available to your Gateway account. The default is `google/gemini-3.8-flash`.

Do not put the key in Vite variables, frontend source, GitHub, chat messages, or a committed `.env` file. Restart/redeploy the backend after adding the environment variable. The `/api/v1/assistant/status` endpoint reports whether credentials are configured without exposing them.

## Behaviour and safeguards

- Uses active catalogue products only; the model is instructed not to invent price, stock, ratings, delivery promises, or policies.
- Returns up to four deterministic product matches from the live database, optionally constrained by a parsed budget; product cards link back to the storefront search.
- Sends product name, brand, category, a shortened description, price, stock and options. It does not send customer identity, address, phone, cart contents, or order history.
- Accepts at most eight recent chat turns, limits message length, and applies a small per-IP in-memory request limit.
- Does not place orders or collect payment credentials.
- Requests consume AI Gateway/model credits. Set account budgets and choose a model appropriate to your cost and quality requirements before enabling it for customers.

The assistant remains in a clear setup-pending state until a Gateway credential is configured. This feature is not active on production merely because the code is merged.
