# KARVIO Global Opportunities — API Contract (Draft)

This contract defines the backend boundary for the job-seeker MVP. It is intentionally separate from the existing commerce routes. No endpoint described here is live until implemented, reviewed, tested, and deployed.

## Proposed base path
`/api/v1/opportunities`

## Opportunity record
```json
{
  "id": "source-scoped-stable-id",
  "title": "Junior QA Analyst",
  "employer": "Employer legal/display name",
  "location": "Hyderabad, India",
  "workMode": "remote",
  "experienceLevel": "fresher",
  "employmentType": "full-time",
  "skills": ["manual testing", "SQL"],
  "description": "Plain-text summary sourced from the employer",
  "sourceName": "Employer careers page",
  "sourceUrl": "https://employer.example/careers/role",
  "sourceVerifiedAt": "2026-12-28T00:00:00.000Z",
  "expiresAt": null,
  "status": "active"
}
```

The example above is illustrative only. Production records must contain a real traceable source; placeholder domains and fabricated employer data must never be accepted as live vacancies.

## Public read endpoints
- `GET /api/v1/opportunities` — paginated search.
- Query: `q`, `location`, `workMode`, `experienceLevel`, `employmentType`, `skills`, `page`, `limit`.
- `GET /api/v1/opportunities/:id` — one active opportunity.
- Responses include `sourceName`, `sourceUrl`, `sourceVerifiedAt`, and a stale/expired indicator.

## Authenticated candidate endpoints (future)
- `GET /api/v1/candidates/me`
- `PATCH /api/v1/candidates/me`
- `GET /api/v1/candidates/me/applications`
- `POST /api/v1/candidates/me/applications`
- `PATCH /api/v1/candidates/me/applications/:applicationId`
- `DELETE /api/v1/candidates/me/saved-opportunities/:opportunityId`

Every candidate query must scope by the authenticated candidate ID from the verified session/token. Never trust a candidate ID supplied in request body or query string.

## Validation and trust rules
- Accept only HTTP/HTTPS source URLs; reject malformed URLs and unsafe protocols.
- Do not expose a listing as active without a source URL and verification timestamp.
- Expire listings based on source status, explicit expiry, or freshness policy.
- Deduplicate by normalized employer + canonical source URL (or provider ID).
- Bound query length, page size, text lengths, arrays, and request rates.
- Escape/render employer-provided descriptions as text; do not inject raw HTML.
- Do not collect OTPs, passwords, bank details, payment data, or government ID numbers for job discovery.
- Never auto-apply, send recruiter messages, or disclose candidate profile/resume without explicit user action.
- Log operational metadata, not full resumes, tokens, or unnecessary personal data.

## Error envelope
```json
{ "success": false, "message": "A concise safe error message", "code": "VALIDATION_ERROR" }
```

## Rollout gates
1. Approve data source terms and ingestion method.
2. Implement schema, indexes, validation and source freshness checks.
3. Add tests for authentication, ownership, stale records, duplicate records, injection, and rate limits.
4. Run staging QA before production deployment.
