# KARVIO production smoke-test checklist

This is a **read-only-first** checklist for verifying the deployed React storefront and Render API. It does not authorize production database writes, real orders, payment captures, or environment changes.

## Known deployment references (checked 2026-12-29)

- Render API origin: `https://karma-store-api-9z8m.onrender.com`
- Health endpoint: `https://karma-store-api-9z8m.onrender.com/api/v1/health`
- Product endpoint: `https://karma-store-api-9z8m.onrender.com/api/v1/products`
- Brand endpoint: `https://karma-store-api-9z8m.onrender.com/api/v1/products/brands`

The health endpoint was observed healthy with MongoDB connected. The product endpoint returned 28 records; the brand endpoint returned an empty list. These are point-in-time observations, not permanent expected counts.

## Vercel environment

For the Vercel project that actually serves the public KARVIO storefront:

1. Set `VITE_API_URL` to the Render API **origin only**: `https://karma-store-api-9z8m.onrender.com`.
2. Do not append `/api/v1` and do not add a trailing slash.
3. Configure it for Production and Preview as appropriate.
4. Redeploy after changing an environment variable.
5. Verify the deployed frontend requests `/api/v1/products` on this API host in browser developer tools.

There are multiple Vercel projects linked to this repository. Confirm the intended public project/domain before changing any project settings. Do not copy an environment value between projects without verifying which project serves the canonical domain.

## Read-only API smoke checks

### Windows PowerShell

```powershell
$api = "https://karma-store-api-9z8m.onrender.com"

$health = Invoke-RestMethod "$api/api/v1/health"
$health | ConvertTo-Json -Depth 5

$catalogue = Invoke-RestMethod "$api/api/v1/products"
"Product count: $($catalogue.count)"
$catalogue.products | Select-Object -First 5 name, category, brand, price, stock, image

$brands = Invoke-RestMethod "$api/api/v1/products/brands"
"Brand count: $($brands.count)"
$brands.brands | Format-Table name, productCount, verificationStatus
```

Expected checks:
- Health returns `success: true` and `database: connected`.
- Catalogue response is successful and has a numeric count.
- Brand response is successful and returns a list (an empty list is a catalogue-data defect, not a healthy brand-directory outcome).
- Product image URLs must not be placeholder/demo URLs for a commercial listing.
- Brand labels must be based on seller-provided or independently verified product ownership; do not infer a brand from generic product names.

## Browser journey checklist

Run against a staging/test environment or use non-mutating pages first.

- [ ] Storefront loads without console errors.
- [ ] Product listing loads and count matches the API response.
- [ ] Category, brand, price, rating and in-stock filters combine correctly.
- [ ] Mobile filter panel opens, closes and preserves selected filters.
- [ ] Clear All resets all filters.
- [ ] Product image failure shows an accessible fallback.
- [ ] Product detail, size selection and stock display agree with the API.
- [ ] Cart quantity and subtotal calculations are correct.
- [ ] COD checkout is tested only with an explicitly designated test environment and test customer data.
- [ ] Order tracking, seller and admin flows are verified with test accounts and test records.
- [ ] CORS permits the intended production frontend origin and rejects unrelated origins.

## Safety gates

- Never use real payment credentials or capture a real payment in a smoke test.
- Never create a real customer order as a test.
- Do not run seed scripts or image-update scripts against production without a reviewed, backed-up, reversible migration plan.
- Do not replace product images with scraped or unlicensed images. Prefer seller-provided assets or images with documented reuse permission.
- Do not mark the release complete based only on a successful build or API health response.
