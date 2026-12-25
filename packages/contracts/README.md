# @karvio/contracts

Shared TypeScript definitions for KARVIO's existing Express catalogue API.

## Current scope

- Product fields mirror `server/src/models/Product.js`.
- Public product-list, product-detail, suggestion, and error response envelopes mirror the existing routes.
- These are compile-time contracts only; they do not change API behavior or add runtime validation.

## Type check

From this directory:

```sh
npm install
npm run typecheck
```

The Express API remains the runtime source of truth. Keep these definitions synchronized when its model or response envelopes change. Validate untrusted request data on the server; TypeScript types do not provide runtime validation.
