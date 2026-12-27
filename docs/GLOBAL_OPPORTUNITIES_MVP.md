# KARVIO Global Opportunities — MVP Plan

## Mission
Help job seekers discover legitimate entry-level opportunities, prepare stronger applications, and track their progress. Start with India and remote-friendly roles, then expand only after the first release is validated.

## Product principles
- Never promise a job, interview, salary, or 100% success.
- Never invent vacancies, employers, recruiter identities, salaries, or application links.
- Show the employer/source, location, work mode, experience level, posting/verification date when available, and the original application URL.
- Clearly label unverified or expired listings and remove them from active recommendations.
- Do not submit applications, message recruiters, or share a user's personal data without explicit authorization.
- Keep the existing KARVIO marketplace, checkout, inventory, seller, and admin workflows unchanged.

## MVP audience
Freshers and entry-level candidates in India, including candidates seeking remote-friendly roles.

## MVP features
1. **Opportunity discovery**
   - Search by role, skill, location, experience level, and work mode.
   - Filters for fresher, internship, junior, and remote/hybrid/on-site.
   - Each result must include a source and direct employer/application link.
2. **Candidate profile**
   - Skills, education, preferred roles, locations, and work mode.
   - Optional resume upload only after secure storage and access controls are implemented.
3. **Application tracker**
   - Candidate-managed statuses: saved, preparing, applied, assessment, interview, offer, rejected, withdrawn.
   - Notes and next-action reminders.
4. **Resume and interview preparation**
   - Resume completeness checklist and role-specific skill-gap guidance.
   - Practice questions and mock interview prompts.
   - AI output must be presented as suggestions, not guaranteed outcomes.
5. **Trust and safety**
   - Report suspicious listings.
   - Warn users against paying recruiters or sharing OTPs/passwords.
   - No collection of bank details, government IDs, or payment credentials for job applications.

## Delivery sequence
### Phase 0 — Product foundation (this PR)
- Record the MVP scope, safety rules, and acceptance criteria.
- Keep this work isolated from production marketplace flows.

### Phase 1 — User experience prototype
- Add a responsive opportunities landing page and search/filter interaction.
- Use clearly labelled sample records only in development; do not present samples as live vacancies.
- Add empty, loading, error, and no-results states.

### Phase 2 — Backend and verified listings
- Design candidate, saved-opportunity, and application-tracking models.
- Add authenticated APIs with ownership checks, validation, rate limits, and audit-safe logging.
- Connect only approved job sources or employer-provided feeds; store source URL and verification timestamp.
- Expire stale listings and prevent duplicate opportunities.

### Phase 3 — Candidate tools
- Add profile and resume checklist.
- Add application tracker and interview practice.
- Add privacy controls, account deletion/export process, and retention policy before accepting sensitive documents.

### Phase 4 — Pilot and measurement
- Pilot with 25–50 consenting job seekers.
- Measure valid-source rate, listing freshness, search-to-save rate, application tracking completion, and user-reported usefulness.
- Fix issues before expanding to more cities or countries.

## MVP acceptance criteria
- Search and filters work on mobile and desktop.
- No vacancy is shown as live without a traceable source and freshness metadata.
- External application links open the original employer/source.
- Candidate records are private and users can only access their own data.
- Application status changes are persisted and recoverable.
- Empty, loading, error, and no-results states are tested.
- Existing storefront, cart, COD checkout, inventory, seller, and admin flows pass their regression checks.

## Success measurement
Success is evidence-based, not a guarantee. The first pilot target is 25–50 active testers and at least 90% of displayed opportunities passing a manual source-and-freshness audit. Review user feedback and conversion before setting larger growth targets.

## Existing system boundary
The current KARVIO repository is a React/Vite storefront, Express API, MongoDB database, and separate Angular admin/seller portal. This MVP must be added incrementally and must not replace the current marketplace architecture.
