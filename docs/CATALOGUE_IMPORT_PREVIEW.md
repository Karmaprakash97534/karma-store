# KARVIO catalogue import preview

Use this workflow to validate a proposed product catalogue file before a human reviews it. The preview is deliberately **non-mutating**: it does not connect to MongoDB, upload assets, create products, or verify brands.

## 1. Prepare a JSON file

Create `catalogue-import.json` as an array of product objects, or `catalogue-import.csv` with the same fields as columns. Example JSON structure (the URLs below are illustrative and are not proof of permission):

```json
[
  {
    "name": "Handloom Cotton Shirt",
    "category": "Fashion",
    "price": 1299,
    "stock": 8,
    "brand": "Seller-supplied brand name",
    "brandEvidenceUrl": "https://seller.example/brand-evidence",
    "image": "https://cdn.example/products/shirt.jpg",
    "assetPermissionEvidenceUrl": "https://seller.example/asset-permission"
  }
]
```

Required fields:
- `name`: product display name.
- `category`: catalogue category.
- `price`: finite, non-negative number.
- `stock`: verified sellable quantity; whole number from 1 to 1,000,000. Zero, missing, fractional, or unverified stock is blocked.
- `category`: must map to one of the approved catalogue allocation buckets (Fashion, Electronics, Beauty, Home & Kitchen, Sports, Toys & Baby, Grocery, Books, Accessories).
- `image`: HTTP or HTTPS product image URL; placeholder URLs are rejected.
- `assetPermissionEvidenceUrl`: HTTP or HTTPS reference to the seller's documented permission or asset provenance.

Optional fields:
- `slug`: canonical product slug; generated from the name when omitted.
- `brand`: seller-provided brand label.
- `brandEvidenceUrl`: HTTP or HTTPS reference for a reviewer to inspect.

Use only seller-provided or otherwise authorized assets. A syntactically valid evidence URL is only a pointer for human review; the preview does not inspect the document, establish ownership, or grant usage rights. Never infer a brand from a product name.

## 2. Run the preview

From the `server` directory:

```bash
npm run catalogue:plan -- ./catalogue-import.json
```

The command prints a JSON report:
- `ready-for-human-review`: required fields and URL-format checks passed; this is not approval to publish.
- `needs-review`: one or more blockers remain.
- Exit code `0`: every row passed the preview checks.
- Exit code `2`: at least one row needs review.
- Exit code `1`: input file, CSV/JSON syntax, or invocation error.

## 3. Human review before any import

Review every row and independently verify:
1. Seller identity and authority to list the product.
2. Image provenance and commercial-use permission.
3. Brand spelling, product-brand relationship, and supporting evidence.
4. Price, category, stock, product attributes, and duplicate listings.
5. Image quality, accessibility text, and product-page rendering.

Do not treat a passing preview as verified brand status or an import authorization. A separate reviewed import/migration, backup and rollback plan are required before any database write. Do not run seed or image-update scripts against production as a substitute for this review.

## Safety boundary

This tool is for local/CI preview only. It performs no database writes and no network verification of the evidence URLs. It does not upload images, change production catalogue records, or touch COD/payment configuration.


## 4. KARVIO catalogue allocation target

The current planning target is 500 active products. The read-only catalogue audit groups common storefront subcategories into these allocation buckets:

| Category | Target |
|---|---:|
| Fashion | 120 |
| Electronics | 80 |
| Beauty | 60 |
| Home & Kitchen | 60 |
| Sports | 50 |
| Toys & Baby | 40 |
| Grocery | 40 |
| Books | 25 |
| Accessories | 25 |
| **Total** | **500** |

Run `npm run audit:catalogue` from the `server` directory to see the active count, each category's current count, the remaining gap, unclassified categories, image issues, and brand-verification status.

The audit is read-only. Category aliases are a reporting aid; review each product's actual taxonomy before import. A category target is a planning goal, not permission to create synthetic inventory. Never set stock above zero unless a seller or supplier has confirmed the quantity available for sale. A brand label is not proof of authorization or an official brand relationship.
