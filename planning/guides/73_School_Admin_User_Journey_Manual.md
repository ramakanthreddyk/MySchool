# School Admin Manual Journey (Story Format)

Last updated: 2026-10-31

This document is a practical end-to-end manual journey for one school admin,
written as a real user story flow. Use it when you want a smooth walkthrough,
not a low-level test checklist.

This journey is limited to currently implemented capabilities. It also records
the timetable/substitute expectations requested by product users and marks what
still needs implementation.

Evaluation basis:

- Manual runbook: [71_Manual_Testing_and_User_Journeys.md](71_Manual_Testing_and_User_Journeys.md)
- Browser journey coverage:
  - [manual-school-journey.test.mjs](../../tests/browser/manual-school-journey.test.mjs)
  - [school-operations.test.mjs](../../tests/browser/school-operations.test.mjs)
  - [school-staff-login.test.mjs](../../tests/browser/school-staff-login.test.mjs)
- Capability status reference: [FEATURE_GAPS.md](../brain/FEATURE_GAPS.md)

## 1. Test credentials and first-login behavior

Use only approved synthetic test users on the approved test database.

- Admin username: `e2e.admin`
- Staff username example: `e2e.staff` (for delegated role checks)
- Parent username example: `e2e.parent` (for family projection checks)

Password handling for manual testing:

- If the admin login is expired/unknown, reset it first using the approved
  setup flow:
  - `npm run auth:setup -- --user-id ed28f070-2244-4b45-a44a-5f814396b987 --preserve-existing-login`
- The app intentionally asks for password replacement at first sign-in after a
  temporary password reset. This is expected behavior.
- Do not record raw passwords in shared notes, screenshots, or tickets.

## 2. School admin journey (current implemented flow)

### Step A: Sign in and land on workspace

1. Open preview URL.
2. Sign in as `e2e.admin`.
3. If prompted, replace temporary password.
4. Select organization: `E2E School Org`.

Expected landing options:

- Overview
- School tools
- School setup (if current role allows)
- Guardians (if current role allows)

### Step B: Open school context

1. From overview, select school card (example: `E2E School One`).
2. Click `School tools`.

Expected actions in School tools:

- `Open school operations — <School Name>`
- Optional `Manage staff` (only when current scope/role allows staff management)

### Step C: Add students

Route:

1. `School setup` -> `Students`.
2. Click `Create student`.
3. Enter required fields and save.

Validation:

- Student appears in list.
- Student detail page opens.
- Edit and save works.

Filtering note:

- Current student list supports search/status style filtering.
- Class/section-first filtering is available in `Payments and receipts` for
  finance/report workflows.
- Use Enrolments/Section context for class-scoped setup checks.

### Step D: Add marks for a test

Route:

1. `School tools` -> `Open school operations`.
2. Go to `Assessments and results`.
3. Create assessment (section, subject, title, date, max mark).
4. Enter result (mark or Grade/GPA).
5. Save results.

Review/publish flow:

- Reviewed/published transitions require proper reviewer authority.
- Correction history should show previous and new values.

### Step E: Add teachers/employees to school

Route:

1. `School tools` -> `Manage staff`.
2. Create staff login (school-issued local login).
3. Assign school role through staff role workflow.

Important behavior:

- Creating login alone does not grant school permissions.
- Role assignment and invitation acceptance are separate actions.
- School tools now surfaces credential paths explicitly:
  - `Employee credentials`
  - `Manage staff access`
  - `Parents and guardians` (for family portal onboarding)

### Step F: Class assignment and operations expectations

What is implemented now:

- Student section placement and lifecycle through enrolment records.
- Attendance register creation/mark/submit/correct per section/date.
- Assessment creation and results flow per section.
- Fees and payments flow (item, mapping, statement, receipt, reversal).
- In `Payments and receipts`, class/section filter + student table workflows:
  - filter students by class/section,
  - search by name/reference,
  - filter report output by date range,
  - open statement directly,
  - generate printable attendance report,
  - generate printable progress report,
  - build a bulk print queue for selected students,
  - build a class packet summary for selected students (attendance + progress + dues),
  - print class packet summary,
  - export filtered class list as CSV,
  - export class packet summary as CSV,
  - run `Generate all outputs` once to produce queue + packet and download a combined CSV bundle (roster + packet + dues snapshot),
  - print fee statement and receipts.

- In `School operations`, schedule visibility workflows:
  - `Schedule and workload` tab,
  - date range and class filter,
  - combined upcoming attendance/assessment workload,
  - printable schedule view.

What is not yet implemented as a complete workflow:

- Timetable/schedule builder with class duration blocks.
- Teacher-to-period timetable assignment UX.
- Teacher-absence substitute assignment workflow.
- Historical substitution audit trail screen ("who taught which class when").

## 3. Manual test script (single-pass)

Use this when running one concise UAT pass:

1. Login as `e2e.admin` and complete password replacement if prompted.
2. Open `E2E School Org` and confirm landing navigation.
3. Go to `School setup` -> `Students` -> create one student.
4. Open student record, edit one field, save, reload, verify persistence.
5. Open `School tools` for target school.
6. In `Assessments and results`, create test and save one result.
7. In `Manage staff`, create one staff login and assign one school role.
8. Verify expected visibility boundaries after role change.
9. Sign out and confirm private data no longer shown.

## 4. Requested next implementation scope (product ask)

The following user stories were requested and should be treated as upcoming
implementation scope:

1. As a school admin, I can create a class timetable with period duration.
2. As a school admin, I can assign teacher -> class -> time slot.
3. As a school admin, when a teacher is absent, I can assign a substitute.
4. As a school admin, I can later view an audit trail of who taught each class.

Suggested delivery slices:

1. Timetable model + CRUD UI + validation (time overlap, school/day scope).
2. Teacher assignment per slot with role/school checks.
3. Substitute workflow with reason, effective date, and conflict checks.
4. Attendance/teaching history projection and report view.

Until these slices are delivered, manual testing should mark timetable and
substitute scenarios as **Not yet implemented** instead of failing unrelated
staff or assessment flows.