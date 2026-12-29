# KARVIO Local Ollama AI Testing

KARVIO supports optional, local AI-assisted QA test-case suggestions through Ollama. The existing deterministic test planner remains available when Ollama is not installed or running.

## Architecture

```text
Admin browser
  -> React Admin Panel / AI-assisted Testing
  -> Express API: /api/v1/ai-testing
  -> Ollama on 127.0.0.1:11434
  -> llama3.2 (default model)
```

The AI routes are protected by the existing admin Bearer-token middleware. Ollama is restricted to loopback addresses; the API does not accept arbitrary remote Ollama URLs. AI-generated scenarios are normalized, limited to 10, and always marked `not-run`. Generating suggestions does not execute tests or modify products, orders, sellers, inventory, payments, or customer records.

## Windows setup

1. Install Ollama from the official download page: https://ollama.com/download/windows
2. Open PowerShell and download the default model:

   ```powershell
   ollama pull llama3.2
   ollama list
   ```

3. Confirm the local Ollama API is responding:

   ```powershell
   Invoke-RestMethod http://127.0.0.1:11434/api/tags
   ```

   Ollama Desktop normally starts the local service automatically. If it is not running, start it with `ollama serve` in a separate terminal.

4. Copy `server/.env.example` to `server/.env` if you have not already done so. Keep the existing MongoDB and admin settings, and set:

   ```dotenv
   OLLAMA_BASE_URL=http://127.0.0.1:11434
   OLLAMA_MODEL=llama3.2
   OLLAMA_TIMEOUT_MS=60000
   ```

5. Start the backend and frontend from the repository root:

   ```powershell
   npm install
   npm run dev
   ```

   The backend must run on the same machine as Ollama. Keep MongoDB and the required admin environment variables configured as described in the main README.

6. Open the local storefront, sign in to the Admin Panel, then open **AI-assisted Testing**:
   - Select a module (product, seller, cart, order, or security).
   - Click **Check Ollama** and confirm the configured model is installed.
   - Enter a requirement and click **Generate AI test cases**.
   - Review the generated cases before turning them into automated tests.

## API endpoints

All endpoints below require the existing admin JWT:

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/ai-testing/modules` | List supported QA modules |
| GET | `/api/v1/ai-testing/ollama/status` | Check local Ollama and model availability |
| POST | `/api/v1/ai-testing/ollama/test-suggestions` | Generate up to 10 AI test-case suggestions |
| POST | `/api/v1/ai-testing/plans` | Generate deterministic rule-based scenarios |

Example request body for the Ollama endpoint:

```json
{
  "module": "order",
  "requirement": "Reject checkout when requested quantity exceeds available stock"
}
```

Requirements must be strings of 1–3,000 characters. Supported modules are `product`, `seller`, `cart`, `order`, and `security`.

## Important deployment boundary

The deployed Render API cannot connect to Ollama running on your personal Windows computer at `127.0.0.1`. The browser calls the deployed API, and loopback refers to the API host itself—not the browser's PC. Therefore, use the local React app and local Express API for this feature unless Ollama is deliberately installed on the API host. Do not expose Ollama's port 11434 publicly or configure a public, unauthenticated model endpoint.

The feature is intentionally unavailable as a cloud AI proxy by default. Do not add a public tunnel or remote Ollama URL to bypass the loopback restriction.

## Test and troubleshoot

Run the deterministic unit and route tests without requiring a running Ollama server:

```powershell
node --test server/src/utils/ollama.test.js server/src/routes/aiTestingRoutes.test.js
```

Common checks:

- **Connection refused:** Start Ollama and retry `Invoke-RestMethod http://127.0.0.1:11434/api/tags`.
- **Model installed: No:** Run `ollama pull llama3.2`, or set `OLLAMA_MODEL` to an installed model name.
- **API cannot connect:** Confirm the Express API is running on the same machine as Ollama and that `OLLAMA_BASE_URL` is loopback.
- **Request timed out:** Allow more time for the model's first response; the configured timeout is bounded to 5–120 seconds.
- **401 response:** Sign in again to the Admin Panel; AI-testing routes require a valid admin session.

Never treat an AI suggestion as a passing test. Execute it through an approved Playwright, Selenium, API, or backend test suite and retain the actual test result separately.
