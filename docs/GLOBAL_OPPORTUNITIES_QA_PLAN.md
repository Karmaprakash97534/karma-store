# KARVIO Global Opportunities — QA Plan

## Scope
Validate the job-search MVP independently from the existing marketplace. Regression checks must confirm that storefront catalogue, cart, COD checkout, orders, seller portal, and admin portal remain unaffected.

## Workstream A — Search and filters
| ID | Scenario | Expected result |
|---|---|---|
| KO-001 | Search by job title | Only matching sourced records appear |
| KO-002 | Search by skill | Matching skill records appear |
| KO-003 | Filter remote/hybrid/on-site | Results match selected work mode |
| KO-004 | Filter fresher/entry-level/internship | Results match experience level |
| KO-005 | Combine keyword and filters | All active filters are applied together |
| KO-006 | No matching results | Helpful empty state; no fabricated suggestions |
| KO-007 | Very long query / invalid page size | Safe validation response; bounded work |

## Workstream B — Listing trust and freshness
| ID | Scenario | Expected result |
|---|---|---|
| KO-008 | Listing has no source URL | It is rejected or hidden from active results |
| KO-009 | Invalid/non-HTTP source URL | Validation rejects it |
| KO-010 | Listing is expired or stale | It is labelled stale or excluded per policy |
| KO-011 | Employer closes vacancy | Listing is deactivated on next source refresh |
| KO-012 | Duplicate source URL ingested twice | One canonical listing remains |
| KO-013 | Demo fixture shown in prototype | Prominent DEMO label; no Apply action |

## Workstream C — Candidate privacy and tracker
| ID | Scenario | Expected result |
|---|---|---|
| KO-014 | Candidate A requests Candidate B profile | 403/404; no data disclosure |
| KO-015 | Candidate submits another candidate ID | Server ignores it; uses authenticated identity |
| KO-016 | Unauthenticated tracker request | 401 |
| KO-017 | Candidate updates own application status | Change persists and is scoped to owner |
| KO-018 | Candidate deletes saved item | Only own saved item is removed |
| KO-019 | User requests data export/deletion | Documented privacy workflow is followed |

## Workstream D — Security and abuse
- Reject script/HTML injection and render descriptions as text.
- Rate-limit search and write endpoints.
- Ensure logs do not include bearer tokens, passwords, OTPs, or resume contents.
- Ensure no auto-apply, recruiter outreach, or third-party profile sharing occurs.
- Display a job-scam warning: never pay recruiters or share OTPs/passwords.

## Workstream E — Marketplace regression
- Storefront loads active products and product details.
- Cart add/remove/quantity and stock limits work.
- COD checkout calculates totals and creates the expected order.
- Seller authentication and ownership boundaries remain intact.
- Admin authentication and catalogue moderation remain intact.

## Release exit criteria
- All critical tests pass in CI and staging.
- Every live vacancy has a traceable source and a freshness timestamp.
- Candidate ownership and privacy tests pass.
- No P0/P1 defects remain.
- Deployment is verified against the deployed URL; a merged PR or green build alone is not proof of production deployment.
