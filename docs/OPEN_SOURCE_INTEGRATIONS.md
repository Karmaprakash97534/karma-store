# KARVIO Open-Source Integration Register

This register tracks third-party open-source projects considered for KARVIO. It does not imply that their code has already been installed.

## AWS Cloudscape Design System
- Source: https://github.com/cloudscape-design/components
- Documentation: https://cloudscape.design/
- License: Apache-2.0; verify the license file for the exact release before adoption.
- Proposed use: React components and design patterns for the internal admin experience.
- Boundary: admin-only. Do not replace the storefront, seller portal, checkout, payment, or order APIs.
- Adoption gate: pin a compatible release, install through npm, commit the generated lockfile, review accessibility and bundle impact, and pass CI.

## AWS Retail Demo Store
- Source: https://github.com/aws-samples/retail-demo-store
- Proposed use: architecture reference for catalog, cart, order, search, and recommendation boundaries.
- Boundary: reference/educational use only; not a drop-in production base. Review its repository license and README before reusing any files.

## Adoption rules
1. Do not copy Amazon proprietary production source code or leaked material.
2. Preserve upstream licenses and required notices when reusing code.
3. Prefer small, isolated integrations over replacing working KARVIO modules.
4. Keep payment credentials, customer data, and seller financial records out of demo code.
5. Run build, lint, unit/integration tests, and manual regression checks before merge or deployment.

## Current status
- Source research and register: documented.
- Cloudscape package installation and UI implementation: not yet started.
- Retail Demo Store: reference only; no source code copied.
