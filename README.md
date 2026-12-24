# Karma Store — Full-stack starter

A React + Vite storefront with an Express API, MongoDB products/orders, shopping cart, COD checkout, and a password-protected admin orders page. Product catalogue and hero now use editorial fashion photography from Unsplash (internet access is required to load those remote images).

## Requirements
- Node.js 20.19+ (recommended for the included Vite version)
- npm
- MongoDB database (local or MongoDB Atlas)

## First-time setup

1. Extract the ZIP and open a terminal in the `karma-store` folder.
2. Install all workspace dependencies:

   ```bash
   npm install
   ```

3. Copy `server/.env.example` to `server/.env`, then set `MONGODB_URI`, a strong unique `ADMIN_PASSWORD`, `ADMIN_JWT_SECRET`, and `SELLER_JWT_SECRET`.
4. Copy `client/.env.example` to `client/.env` if you need to change the API URL.
5. Start both frontend and backend:

   ```bash
   npm run dev
   ```

6. Open the Vite URL shown in the terminal (usually `http://localhost:5173`).
   - API health check: `http://localhost:5000/api/v1/health`
   - Admin page: `http://localhost:5173/admin`

## Add demo products

With `server/.env` configured and MongoDB accessible:

```bash
npm run seed
```

The seed script upserts the four demo products by their slug (it updates matching demo products and inserts missing ones). It does not delete the whole products collection. Review the product image URLs before using the demo catalogue in production.

## Useful commands

```bash
npm run dev:client
npm run dev:server
npm run build
npm run lint
```

## Environment and security
- Never commit `.env` files or credentials. `.env.example` files contain placeholders only.
- Rotate any database password or admin password that was previously shared in an archive, screenshot, chat, or repository.
- Admin APIs use a short-lived (2-hour) signed Bearer JWT issued by `POST /api/v1/admin/login`. The Angular admin portal keeps this token in memory and clears it when the API reports an expired session.
- Set `ADMIN_PASSWORD` to a unique password of at least 12 characters and `ADMIN_JWT_SECRET` to a cryptographically random secret of at least 32 bytes. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` and store it only in Render environment variables or your local `.env`.
- Seller access uses `SELLER_JWT_SECRET`; keep it separate from `ADMIN_JWT_SECRET` and make it at least 32 bytes.
- Login throttling is currently process-local. Use a shared rate-limit store before running multiple backend instances. Add audit logging and MFA before handling high-value production operations.
- Configure production CORS to the exact deployed frontend origin.
- Use a dedicated least-privilege database user and backups.
- Add a payment provider only through a server-side integration; the current checkout supports COD only.

For Vercel + Render production deployment, follow [DEPLOYMENT.md](./DEPLOYMENT.md).

## Project layout

```text
client/   React UI, Vite, storefront and admin page
server/   Express API, MongoDB models, product/order routes
```

This is a stronger project foundation, not a claim of security certification or a fully audited production deployment. Test the deployment, secrets, order concurrency, and business rules before accepting real customer orders.
