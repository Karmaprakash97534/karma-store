# KARVIO AI shopping assistant

## What it does

The React storefront includes a floating shopping assistant. The Express API:

1. Validates and limits the customer's message.
2. Reads up to 10 active, approved products from MongoDB using terms from the question.
3. Sends only a small, selected product context to the OpenAI Responses API.
4. Returns a concise answer to the storefront.

The assistant is instructed not to invent product details, prices, stock, delivery promises, or return policies. It does not receive customer accounts, orders, addresses, payment details, or authentication tokens.

## Backend configuration

Set these variables in the **backend** environment (for local development, in `server/.env`; for hosting, in the API service's secret environment settings):

- `OPENAI_API_KEY`: an OpenAI API key. Keep it private; never add it to Vite/client variables or commit it.
- `OPENAI_MODEL`: a model enabled for the API project.

The assistant stays disabled until both backend values are configured. The customer widget is also hidden unless the storefront staging build explicitly sets `VITE_ENABLE_AI_ASSISTANT=true`; the default is `false` so a preview cannot accidentally send requests to the currently configured production API. Check availability with:

```http
GET /api/v1/ai/status
```

Ask a question with:

```http
POST /api/v1/ai/assistant
Content-Type: application/json

{"message":"Show me everyday products under 500 rupees"}
```

Messages are limited to 1,200 characters. The provider request has a 12-second timeout and asks the API not to store the response. Provider credentials are sent only as a server-side Bearer token.

## Cost and production notes

OpenAI API usage is billed separately from a ChatGPT subscription. Set a project budget and monitor API usage before enabling the feature for customers.

The current 8-requests-per-10-minutes IP limit is held in the Node.js process. It is a basic abuse guard, not a distributed production rate limiter. Before running multiple API instances or promoting this feature broadly, move the limit to a shared store, add provider spend alerts, and run abuse/load tests.

No API key is included in this repository. No hosting variables are changed by this code change. The feature branch does not deploy or modify production by itself.
