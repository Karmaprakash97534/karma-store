# KARVIO customer accounts

## API endpoints

- `POST /api/v1/customers/register` — create an account with name, email and a password of 12–128 characters.
- `POST /api/v1/customers/login` — sign in and receive a 7-day bearer access token.
- `GET /api/v1/customers/me` — return the authenticated customer profile.
- `GET /api/v1/customers/me/orders?page=1&limit=10` — return only orders linked to the authenticated customer.
- Checkout accepts the optional customer bearer token. Orders created while signed in store the server-verified customer ID. Guest checkout remains available.

## Render environment configuration

Set `CUSTOMER_JWT_SECRET` in the backend service environment before enabling customer accounts in production. Generate a unique value locally with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copy the generated value directly into Render's secret environment variable field. Do not commit it, paste it into source files, or share it in chat. Restart/redeploy the backend after setting it.

## Validation

The backend CI runs unit tests for password hashing, token signature verification and tamper rejection, and syntax checks for the customer model, routes, middleware and authentication utilities.

## Security and current limitations

- Passwords use Node.js scrypt with a per-password random salt; plain-text passwords are never stored.
- Customer access tokens are signed with a dedicated secret and expire after seven days.
- Registration and login validate input; login attempts are throttled per process/IP.
- Customer order history queries are scoped by the customer ID derived from the signed token, never a customer ID supplied by the browser.
- Email verification and password-reset flows are not implemented. The API marks new accounts as `emailVerified: false`; do not treat the email as verified.
- Orders placed as a guest or before account linking are not automatically attached to a customer account. Do not attach them using only a phone number or an order ID.
- Customer review submission and verified-buyer labels remain disabled until email/customer identity and delivered-order ownership verification are completed.
- The storefront currently keeps the bearer token in sessionStorage for the active browser tab. An HttpOnly secure-cookie session is a stronger production option and should be considered before handling sensitive payment data.
- This change does not migrate or rewrite existing order records and does not touch stock, payments, seller balances, or customer PII.
