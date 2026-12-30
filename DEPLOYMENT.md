# Karma Store deployment guide

## 1. Deploy the API (Render)

1. Push this project to a GitHub repository you control.
2. In Render, choose **New > Blueprint** and select the repository. Render reads `render.yaml`.
3. Set these environment variables in the Render service:
   - `MONGODB_URI`: MongoDB Atlas connection string for your database. Create a database user with only the permissions needed by this app and allow the Render service to connect in Atlas Network Access.
   - `CLIENT_URL`: the exact Vercel storefront origin (no trailing slash).
   - `ADMIN_PASSWORD`: a long, unique password.
   - `ADMIN_JWT_SECRET`: a cryptographically random secret of at least 32 bytes, used only for admin access tokens.
   - `SELLER_JWT_SECRET`: a different cryptographically random secret of at least 32 bytes, used only for seller access tokens.
4. Deploy and wait for a successful health check at `https://YOUR-API.onrender.com/api/v1/health`. A healthy response includes `success: true`; `database` should be `connected`.
5. Optional: seed the demo catalogue locally after setting `server/.env`, using `npm run seed`. Review demo names, prices, stock and image URLs before production use.

## 2. Deploy the React storefront (Vercel)

1. Import the GitHub repository into Vercel.
2. Set **Root Directory** to `client`.
3. Framework preset: **Vite**. Build command: `npm run build`. Output directory: `dist`. Install command: `npm install`.
4. Add `VITE_API_URL` with the API origin from Render (no `/api/v1` suffix and no trailing slash).
5. Redeploy after adding/changing environment variables. The client uses `localhost:5000` only in Vite development mode, not as the production fallback.

## 3. Java microservices security configuration

If deploying the Identity Service and Order Service, set `KARVIO_JWT_SECRET` in **both** services to the same unique, cryptographically random value of at least 32 UTF-8 bytes. Keep it in the hosting provider's secret manager, never in Git. These services intentionally have no committed default: they should fail to start when the secret is missing or too short rather than silently using a known key.

For local development, set a throwaway local value in your untracked environment or IDE run configuration. Never reuse it in staging or production.

## 4. Local development (Windows PowerShell)

```powershell
# From the repository root
npm install
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
# Edit server/.env and enter a valid MONGODB_URI and a unique ADMIN_PASSWORD
npm run seed
npm run dev
```

Open `http://localhost:5173`. Check API health at `http://localhost:5000/api/v1/health`. If seeding fails, first verify MongoDB Atlas credentials and network access.

## Important

- Never commit `.env` files or paste real database credentials into public issues or chat. If a credential was exposed, rotate it.
- Product photos currently use Unsplash-hosted fashion photography; these editorial/demo photos are not proof of the exact physical item for sale. Use your own licensed product photos for the actual catalogue.
- The customer storefront currently offers Cash on Delivery. Do not advertise online checkout until the storefront integration and verified payment webhooks are deployed and tested.
- Admin access currently uses a shared configured password to issue short-lived signed tokens; use a unique strong password and JWT secret, and plan a multi-user admin identity/audit system before public launch.
- A successful frontend build does not prove that MongoDB, CORS, product images, checkout, or deployed environment variables work. Test the live API and a complete test order before launch.
