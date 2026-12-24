# KARVIO Seller Account API

## Approval and activation flow

1. A customer submits a seller application through `POST /api/v1/sellers/applications`.
2. An admin reviews it through the existing admin-only application endpoints.
3. When an admin approves an application, KARVIO creates a pending seller account and returns a one-time activation token in that admin response.
4. The admin must deliver that token to the applicant through a trusted private channel. The token expires after 24 hours and only its SHA-256 hash is stored in MongoDB.
5. The seller sets a password with `POST /api/v1/sellers/activate`. Passwords are stored as salted scrypt hashes.
6. The seller signs in through `POST /api/v1/sellers/login` and receives an 8-hour HS256 bearer token.

The activation token is a credential. Do not paste it into public issue comments, source code, screenshots, or logs. Email delivery is not configured yet; admins must securely deliver the token manually until a verified email/OTP service is added.

## Environment variables

Set `SELLER_JWT_SECRET` on the backend host to a randomly generated secret containing at least 32 bytes. Keep it in Render Environment settings or a secrets manager; never commit it to Git. Existing `MONGODB_URI` and `ADMIN_PASSWORD` settings are still required for their respective features.

## Seller endpoints

- `POST /api/v1/sellers/activate` — body: `{ "token": "...", "password": "12+ characters" }`
- `POST /api/v1/sellers/login` — body: `{ "email": "...", "password": "..." }`
- `GET /api/v1/sellers/me` — requires `Authorization: Bearer <accessToken>`
- `GET /api/v1/sellers/me/products` — seller-owned inventory
- `POST /api/v1/sellers/me/products` — create a product listing
- `PATCH /api/v1/sellers/me/products/:id` — update only a product owned by the signed-in seller
- `DELETE /api/v1/sellers/me/products/:id` — hide only a product owned by the signed-in seller

Seller-created products are inactive until an admin reviews and publishes them. Seller product queries are scoped by the authenticated seller ID.

## Production hardening still required

The included login throttle is in-memory and per-process. Before public production traffic, move throttling to a shared store (for example Redis), add security monitoring and refresh/revocation strategy, deliver activation links through verified email/OTP, and review admin authentication. HTTPS must be enforced by the hosting platform.
