# KARVIO Perl legacy product normalizer

A dependency-light CLI utility for converting legacy product JSON lines into a consistent product shape. It supports common aliases such as `product_code`, `product_name`, `selling_price`, `currency_code` and `quantity`.

## Run tests

Requires Perl 5.30+; the utility uses core modules only:

```bash
prove -v t
```

## Run

```bash
printf '%s\\n' '{"product_code":"TEE-001","product_name":"Cotton Tee","category_name":"Fashion","selling_price":"499.00","currency_code":"INR","quantity":"12"}' | perl bin/normalize-products.pl
```

Each non-empty input line produces one JSON result with `ok: true` and a normalized product, or `ok: false` and an error. Invalid rows do not stop subsequent rows.

This utility does not connect to MongoDB, change stock, create products, import images or write to production. Review normalized output and run a separate authorized import process after reconciliation.
