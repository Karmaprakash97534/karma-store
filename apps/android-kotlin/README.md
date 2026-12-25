# KARVIO Android Kotlin foundation

This repository module contains the platform-independent Kotlin shopping domain layer intended for reuse by a future native Android app.

## Included
- Validated product display model.
- Cart line quantity validation.
- Client-side estimated subtotal and item count.
- Tests for empty carts, mixed currencies, invalid values and arithmetic overflow.

## Run tests

Requires JDK 21 and Gradle 8.10.2 or compatible:

```bash
gradle test
```

Run from this directory.

## Important boundary

This is a Kotlin/JVM core module, not a packaged Android application or APK. It does not call the live API, persist customer data, or handle login, checkout, payments, shipping or inventory. Display prices and cart totals are estimates only. The backend must be authoritative for price, discount, stock and checkout validation. Android UI, secure authentication, API integration, accessibility and device testing remain future work.
