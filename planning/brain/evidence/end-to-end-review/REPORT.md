# End-to-end review — 30 October 2026

The tested school slices pass in isolated browser environments. A complete
deployment-to-school-to-family journey is still blocked by the prerequisites
below. No task was marked complete from fixture approvals.

Update after the fix-and-retest pass: migrations 0059–0062 are now applied,
the actual PostgreSQL-backed server starts and the seeded school account logs
in. The manual preview also includes an exact prepared staff review and its
connected test now covers invitation, assignment and revocation. The earlier
58-migration and preview-staff blockers below are superseded as described here.

## Results

| Check | Observed result | Limit |
| --- | --- | --- |
| Local login | Passed on desktop/phone: replacement, password change, session rotation and logout | Synthetic identities |
| Connected manual preview | Passed: owner login/MFA, student creation, staff issuance, staff first login/MFA, prepared invitation/acceptance, separate role assignment, authorised student view, revocation and logout recovery | Arbitrary newly issued staff remains unapproved; the prepared review is fixture-only |
| Profiles, school/year activation, calendar and setup | Four browser groups passed | Synthetic reviews and prerequisites |
| Staff invitation and role handoff | Passed on desktop/phone in its prepared fixture | Review policy is prepared by the test, not through real onboarding |
| Student registry | Passed on desktop/phone: create/edit, retry, conflict and access revocation | Isolated registry policy |
| Enrolment lifecycle | Passed on desktop/phone | Initial draft is created through HTTP, not the browser creation form |
| Attendance, published results, fees, receipts and reversal | Passed desktop transaction journey | Phone covers navigation and overflow only |
| Contracts | OpenAPI parser, implementation contracts and delivery plan passed after fixes; 34 planning validation cases passed | Structural evidence, not runtime acceptance |
| Configured PostgreSQL | Rollback preflight passed; migrations 0059–0062 applied; database and source now have 62 matching migrations | No real business approval or staff role was created |
| Real server composition | Backend/frontend started; seeded account login, identity, memberships, access context and school list returned successful responses; no browser errors or phone overflow | Existing MFA was not reset and protected business writes were not attempted with that account |
| PostgreSQL rollback checks | 3/3 passed: local platform browser onboarding, migration/grant safety and employee identity eligibility/privacy | Synthetic accounts/reviews rolled back; concurrency and real reviewer provisioning remain open |

Ten distinct browser test groups passed. The eight-group workflow run preceded
the contract fixes; the affected profile and connected-preview tests were rerun
after the fixes and both passed. No full unit or browser regression suite ran.

The subsequent fix-and-retest run passed three PostgreSQL groups and three
isolated browser groups on unchanged source (connected manual school, staff
login/role handoff and students). Tests that assumed exactly 58 installed
migrations were corrected to stage only pending source migrations and prove
the original history/function definitions are restored after rollback.

## Confirmed blockers and coverage gaps

1. **Database version mismatch resolved.** Migrations
   `0059_local_session_proof.sql`, `0060_platform_local_assurance.sql`,
   `0061_platform_local_owners.sql` and `0062_employee_local_identity.sql` were
   pending during the first read-only check. They were then validated inside a
   rollback-only transaction and applied with the trusted migration connection.
   Backend startup applied the runtime grants and the real seeded school login
   was checked. External deployment and owner concurrency are still unverified.
2. **Prepared preview staff handoff resolved; actual reviews remain required.**
   `synthetic.staff` now has an exact isolated review prerequisite. The connected
   test completed invitation, acceptance and separate assignment, verified student
   access, then revoked it and confirmed private details were removed. Newly
   issued accounts do not inherit that review. This does not provide real
   reviewer provisioning or approve an actual school employee.
3. **Family delivery remains blocked.** Administrative profiles contain F01–F09
   bundles rather than the catalogue's portal module. The combined child overview
   is explicitly closed pending independent purpose, payer and module checks.
   No successful guardian or payer journey is claimed.
4. **The whole school is not one integrated tested journey yet.** Calendar,
   activation, placement, results and finance use separate prepared fixtures.
   Initial browser enrolment creation and full phone operations still need proof.
5. **Operational acceptance is incomplete.** Real reviewer provisioning, factor
   recovery, PostgreSQL owner concurrency, deployment startup and the remaining
   target feature groups have not been accepted by this review.

## Defects fixed during review

- Profile operations referenced the absent `platform.access_profiles` consumer;
  their canonical consumer is now the actual `platform.onboarding` route.
- The profile assignment contract referenced undefined `G-AUDIT`; its atomic
  owner/audit condition is now defined in the canonical guard registry.
- Profile assurance wording now describes strong-provider or platform-specific
  session-bound local MFA with the SQL owner's current binding/proof checks.
- Contract regeneration now preserves existing task review-reason metadata.
- The migration CLI uses the shared PostgreSQL/TLS connection settings.
- Real PostgreSQL tests preserve deployed function definitions and migration
  history instead of assuming the database must remain at version 58.
- The disposable preview prepares one exact staff account/review without
  automatically assigning it a role or extending review to newly issued users.

Published migration files and business approvals were preserved. The later
fix pass applied the four pending migrations and refreshed runtime grants;
it did not create real staff roles or reviewer approvals.

## Reproduction

Run the connected disposable journey:

```powershell
node --test --test-concurrency=1 tests/browser/manual-school-journey.test.mjs
```

Run the selected school workflows:

```powershell
node --test --test-concurrency=1 tests/browser/setup.test.mjs tests/browser/calendar.test.mjs tests/browser/activation.test.mjs tests/browser/access-profile.test.mjs tests/browser/school-staff-login.test.mjs tests/browser/students.test.mjs tests/browser/enrolment-lifecycle.test.mjs tests/browser/school-operations.test.mjs
```

Run contract checks:

```powershell
node scripts/parse-contract.mjs
node planning/contracts/Validate-Implementation-Contracts.cjs
node planning/contracts/Validate-Delivery-Plan.cjs
node planning/contracts/Test-Delivery-Validation.cjs
```

Run rollback-only checks on the configured PostgreSQL target:

```powershell
$env:MYSCHOOL_REAL_DATABASE_TEST='rollback-only'
node --env-file=.env.runtime --test --test-concurrency=1 tests/database-startup-postgres.test.mjs tests/employee-local-postgres.test.mjs tests/browser/platform-local-postgres.test.mjs
```

The connected test starts a fresh loopback preview, uses credentials only in
memory, and stops its own processes. The user's existing preview is separate.
Screenshots were inspected: [student](student.png) and
[staff access boundary](staff-access-boundary.png), plus the prepared
[authorised staff view](reviewed-staff.png). They contain synthetic data.
