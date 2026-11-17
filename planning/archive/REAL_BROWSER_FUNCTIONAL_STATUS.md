# Real Browser Functional Status (2026-10-31, admin/staff reliability pass)

## Current live session and class-first roster follow-up — 2026-10-31

### Live effective access-context
- Read-only requests to the configured backend origin
  `http://127.0.0.1:52888` returned 200 for `/api/v1/me`,
  `/api/v1/me/memberships`, and the tenant access-context endpoint.
- `/api/v1/me` identifies user `b0d19491-3c3f-446e-9f5c-fb42c3245edb`,
  `auth_level: basic`, `password_available: true`, and one active membership in
  `E2E School Org`. This confirms password sign-in is configured, not the
  account's current password.
- The effective `permission_keys` are exactly `portal.attendance`,
  `portal.children`, and `portal.results` on the school-scoped binding. The
  access-context also contains many capability grants, but these are not
  effective operation permissions and do not authorize school-admin actions.
- The workspace itself loads and lists `E2E School One`, but shows
  `School actions unavailable`; the staff-invitations panel asks to verify
  sign-in. No admin/staff operation page was opened.
- Direct diagnostic requests to port `5195` returned 404 because it serves the
  preview frontend; the configured API on `52888` returned 200. Those manual
  wrong-origin 404s are not application failures.
- The existing approved admin account is `e2e.admin`, but its current password
  is not available in the trusted browser/environment. The documented recovery
  path issues/resets a temporary password, which this task forbids. I did not
  try the historical initial password, sign out the current session, reset
  credentials, or write shared school data.
- The latest earlier live snapshot in this report identified `e2e.staff` as
  the operational account (84 effective permissions including attendance,
  assessment, and fee lists) and `e2e.admin` as lacking phase-1 list rights
  (19 permissions). Those are historical results; neither was freshly checked
  in the current browser session.

### Workflow outcomes in the current live session
The workspace shell loads, but each operation below is unreachable from this
session. No form was opened or saved, so persistence is not verified. The last
column records only permissions actually effective in this session; it does
not infer the administrator's required permission set.

| Workflow | Loads in school UI | Form usable | Saved data persists | Effective permission in this session |
| --- | --- | --- | --- | --- |
| Academic years, grades, sections | No; school actions unavailable | Not reached | Not tested | None for school setup; effective keys are portal-only |
| Employee management | No; admin/staff controls unavailable | Not reached | Not tested | None for employee/staff administration |
| Student registration and enrolment | No; student setup unavailable | Not reached | Not tested | `portal.children` only; no admin student/enrolment permission |
| Attendance | No school-operations page | Not reached | Not tested | `portal.attendance` only; no school attendance-operation permission |
| Exams and marks | No school-operations page | Not reached | Not tested | `portal.results` only; no assessment-operation permission |
| Fees and payments | No school-operations page | Not reached | Not tested | None for finance/payment operations |

No feature is marked `VERIFIED` from this live session. These are access-blocked
observations, not evidence that the underlying feature is missing. The earlier
isolated staff-login and class-first tests are not live-account acceptance.

### Class/section Playwright failure: resolved in isolated test coverage
- The original failure was not a selector or loading race. The fixture attached
  `sections.list` to `registrar`, although the access contract permits it only
  to `academic_head` or `teacher`; setup reads also require the same binding's
  `sections.view` / `students.view` capabilities, and named student search
  requires `students.view.personal`.
- The test fixture now grants those existing permissions to their eligible
  school-scoped role templates. Production authorization and the class filter
  were unchanged. The section and student reference endpoints returned 200 and
  the expected sections appeared in the select.
- Added a focused browser journey with two sections, 999 synthetic students in
  one section, active enrolments, and an out-of-school sentinel. It verifies
  class-first search, pagination through 300/600/900/999 rows, and school
  isolation.
- The pagination expectation needed a third 300-row increment to reach all
  999 records; the test asserts the 901-row intermediate state and final 1,000
  table rows (header plus 999 students).
- Focused command:
  `node --test --test-concurrency=1 --test-name-pattern="School operations filters realistic student rosters by class first" tests/browser/school-operations.test.mjs`
  - PASS 1/1; test duration 112,551.6 ms; runner duration 114,519 ms.
- An earlier full operations run failed later at the unrelated
  `Correction recorded.` assertion, after passing the original class-option
  selection. The full journey was not rerun after the final fixture edits, so
  that assessment-correction result remains unverified in the final state.

### First remaining blocker
- A current authenticated `e2e.admin` browser session using its existing
  password is required to evaluate the requested admin workflows. The current
  password is not available here, and the documented recovery is a credential
  reset, explicitly disallowed by this task. Resume only after the user signs
  in through the shared browser with the existing credential; then verify the
  pages and record actual requests, form behavior, saves, and effective
  permissions. Do not reset the password or seed/alter roles.

### Minimum teacher functionality needed after the admin journey
- Runtime-source search found no teacher-assignment, timetable, or
  assignment-scoped attendance/assessment implementation. Existing
  `teaching_assignments.*` and `timetable_versions.*` entries are catalogued in
  the permission/schema contracts, but the corresponding backend, UI, and
  database runtime code is absent.
- The minimum first slice is an admin-managed, school/academic-year-scoped
  assignment linking an active employment record to exactly one section or
  teaching group and a subject, with effective dates and a versioned audit
  trail. Resolve it from the authenticated teacher's employee identity; never
  infer subject/class authority from a generic teacher role or capability
  grant.
- Add a published timetable version whose slots reference those assignments
  and contain weekday, start/end time, and optional room; reject teacher,
  section, and room overlaps before publish. The teacher's first usable view is
  their own current assignments and timetable only.
- Then connect existing attendance marking/submission and exam-result entry to
  the same current assignment scope (teacher + section + subject + effective
  date), while preserving separate admin correction/review/publish authority.
  Acceptance must include teacher login, assignment visibility, timetable,
  permitted attendance/marks, and negative checks for unassigned classes and
  cross-school records. Do not implement this slice until the requested admin
  journey is evaluated.

## Scope and constraints used
- Live target: configured Railway environment through `preview:manual` (`http://127.0.0.1:5195`).
- Reused existing current credentials (no new credential reset in this pass).
- No role seeding and no permission broadening.
- Focus: investigate admin/staff failures, fix one genuine blocker, verify in real browser.

## Investigation: what was actually failing

### Access-context and effective permissions
- `e2e.staff` (`a9d8e3e7-f3e3-4002-aab0-d885ad57ddc0`):
  - `access-context` returned 84 effective `permission_keys`.
  - Included `attendance_sessions.list`, `assessments.list`, `fee_items.list`, `fee_payments.list`.
- `e2e.admin` (`ed28f070-2244-4b45-a44a-5f814396b987`):
  - `access-context` returned 19 effective `permission_keys`.
  - Did **not** include phase-1 operations keys (`attendance_sessions.list`, `assessments.list`, `fee_items.list`, `fee_payments.list`).

### Captured failing API requests (live)

Observed while opening school operations for `e2e.admin` before fix:
- `GET /api/v1/tenants/{tenant}/academic-years?...` -> `403 FORBIDDEN`
- `GET /api/v1/tenants/{tenant}/students?...` -> `404 NOT_FOUND`
- `GET /api/v1/tenants/{tenant}/enrolments?...` -> `403 FORBIDDEN`
- `GET /api/v1/tenants/{tenant}/attendance-sessions?...` -> `404 NOT_FOUND`
- `GET /api/v1/tenants/{tenant}/assessments?...` -> `404 NOT_FOUND`
- `GET /api/v1/tenants/{tenant}/sections?...` -> `403 FORBIDDEN`

Observed for `e2e.staff`:
- repeated `GET /api/v1/tenants/{tenant}/academic-years?...` -> `403 FORBIDDEN`
- other staff operations views remained interactive.

Interpretation:
- These 403/404 responses are mostly intentional backend authorization/not-found protections.
- Genuine issue was **frontend routing/gating exposure** for users without effective phase-1 permissions.

## First genuine blocker fixed

### Root cause
- `frontend/workspace.js` used capability-grant-derived fallback (`phase1PermissionsFromCapabilities`) to decide:
  - whether school operations should be exposed,
  - which operations permissions to pass into school operations.
- This fallback exposed operations affordances even when effective `permission_keys` denied them, leading to predictable 403/404 cascades and misleading unusable navigation.

### Code change made
- Updated `frontend/workspace.js`:
  - removed capability-grant fallback mapping for phase-1 UI gating.
  - now derives school operations visibility and permissions from scoped effective binding permission keys only.

## Live browser verification (before vs after)

### `e2e.admin`
- Before:
  - Could open school-operations affordance despite lacking phase-1 effective permissions.
  - Triggered multiple 403/404 API failures listed above.
- After:
  - School operations entry is suppressed for this access context.
  - UI shows `School tools unavailable` with disabled quick actions.
  - No new operations API failure traffic was generated in this state.

### `e2e.staff`
- After fix:
  - Can sign in, select organisation/school, and open School tools.
  - Operations tabs (`Attendance`, `Assessments and results`, `Fees and dues`) remain interactive.
  - Known repeated `academic-years` 403 remains (not fixed in this slice).

### Parent handling (`e2e.parent`)
- Family portal remains unreleased; this journey is correctly treated as blocked.
- Parent now lands on workspace with `School actions unavailable` instead of staff-operations affordances.

## Focused Playwright regression checks
- `node --test --test-concurrency=1 tests/browser/school-staff-login.test.mjs`
  - PASS (1/1).
- `node --test --test-concurrency=1 tests/browser/school-operations.test.mjs`
  - The earlier run failed at class-filter section selection; the root cause and
    focused isolated regression are recorded above. The full journey now
    proceeds past that selector but still fails later at result correction.

## Roles affected by this fix
- Directly improved: `e2e.admin`, `e2e.parent` (unauthorized operations affordance removed).
- Preserved: `e2e.staff` (authorized operations remain reachable).

## Remaining blocked features
- Family portal remains blocked by release gate (expected).
- Staff operations still emit repeated `academic-years` 403 under current role projection.

## Next meaningful functionality blocker
- Remove or defer unauthorized reference-data fetches inside School operations (especially `academic-years`) so authorized staff workflows remain clean and do not generate repeated avoidable 403 noise.
