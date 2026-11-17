# Playwright Smoke Report

**Run date:** 2026-10-31  
**Scope:** Existing Playwright harness, selected fixture-only school workflows. No configured-database end-to-end run was attempted.

## Result

- **Fixture smoke: PASS** — 2 tests passed, 0 failed, 0 skipped.
- **Configured PostgreSQL E2E: BLOCKED, not run.** The configured runtime target is a shared Railway host, no preview listener was running, no smoke-specific credential variables or trusted disposable-database marker were present, and existing credentials were not obtained or changed. `preview:manual` starts the backend, whose startup can apply migrations and grants. Without an explicitly approved disposable target and safe startup boundary, launching it would not be a read-only smoke.
- **Family/parent access: BLOCKED by the current release gate.** The Family navigation remains hidden and current portal HTTP routes intentionally return 404. The smoke verified that this boundary stays closed; it did not and must not claim a positive parent-results journey.

## Commands And Timing

Executed the focused command:

```powershell
npm run test:browser:smoke
```

Measured the same command with the spec reporter:

```powershell
npm run test:browser:smoke -- --test-reporter=spec
```

Observed results and timing:

- `Family navigation and combined child overview stay closed until projection owners are approved` — PASS, 7.80 s.
- `School operations browser journey: attendance, reviewed results, fees, receipt and reversal on desktop/phone` — PASS, 19.99 s.
- Node test-runner duration: 30.69 s.
- PowerShell wall-clock duration, including npm startup: 33.27 s.
- Slowest test: school operations, 19.99 s. Fixture/web/browser setup is included in each test duration; a separate setup-only duration was not instrumented. Configured backend startup overhead is not available because that runtime was not started.

The first smoke attempt failed while waiting for the expected 503 status message. The test installed its route interception after opening the operations panel, which had already initiated the reference-list request. Moving the interception before panel opening corrected the test ordering; the final focused run passed. No configured API or screen failure was observed.

## Follow-up Staff Workflow

On 2026-10-31, the staff login journey was rerun after consolidating staff navigation and correcting credential-success copy:

```powershell
node --test --test-concurrency=1 tests/browser/school-staff-login.test.mjs
```

**PASS** — 1 browser test, 0 failures, 0 skips; 39.48 s runner duration (37.94 s test duration). The scenario covered desktop and phone, confirmed one staff-management destination, verified login issuance grants no role, then exercised separate role assignment and revocation. Two intermediate attempts exposed stale test navigation assumptions; the test was updated to follow the staff hub into management and invitations. This remains isolated-fixture evidence, not configured-PostgreSQL acceptance.

## Journey Status

`PASS (fixture only)` means the selected browser test verified the listed behavior against its isolated fixture. It is not configured-PostgreSQL acceptance. `BLOCKED` means a safe configured run could not be made or a required source owner is intentionally unreleased. `NOT TESTED` means this focused command did not exercise the journey.

| # | Journey | Status and evidence |
|---|---|---|
| 1 | Platform administrator creates an organisation and enables schools | **BLOCKED** — no safe configured-database run; this smoke does not cover the reviewed first-school launch. |
| 2 | Organisation administrator configures multiple schools | **BLOCKED** — no safe configured-database run; not covered by this smoke. |
| 3 | School administrator sets academic years, classes, sections, subjects, and staff | **BLOCKED** — no safe configured-database run; not covered by this smoke. |
| 4 | School admits students, assigns guardians, and enrols them in classes | **BLOCKED** — no safe configured-database run; not covered by this smoke. |
| 5 | School administrator creates teacher accounts and assigns teaching responsibilities | **BLOCKED** — no safe configured-database run; teaching-assignment owner is not released. |
| 6 | Teacher signs in, sees assigned classes, records attendance, and enters results | **BLOCKED** as a teacher-assignment journey — the fixture test exercises school-scoped attendance/results, but no teacher-to-section assignment owner is present. |
| 7 | School creates exams, enters marks or grades, reviews, and publishes results | **PASS (fixture only)** — grade-only result persistence, independent review/publication, and correction history passed. Configured-database acceptance remains blocked. |
| 8 | Parent signs in and sees only their children's information | **BLOCKED by release gate** — the test passed the expected hidden-navigation/404 denial; positive parent projection is deliberately unreleased. |
| 9 | School records fees, receives payments, issues receipts, and reviews dues | **PASS (fixture only)** — fee mapping, retry, payment/receipt, and independent reversal passed. Configured-database acceptance remains blocked. |
| 10 | Administrator generates class-level reports and printable student records | **NOT TESTED** — latest report/export outputs are outside the selected smoke assertions. |
| 11 | Student is promoted, fails/repeats, changes section, or transfers schools | **NOT TESTED** — the selected smoke excludes enrolment lifecycle; promotion/transfer is not a released complete journey. |
| 12 | Teacher leaves, changes subjects, or is temporarily replaced | **BLOCKED by missing owner** — workforce leave, assignment changes, and substitute workflow are not released. |

## Avoided Operations

These commands were deliberately not run:

- `npm run preview:manual` — backend startup can apply migrations and grants against the configured target.
- `npm run db:provision:live-journey` — provisions synthetic roles, policies, and records, including a parent binding.
- `npm run auth:setup` — can reset credentials; no reset was authorized or needed for the fixture smoke.
- `npm run test:browser` — broader suite was outside this smoke request.

The smoke uses existing `playwright-core` and the repository's fixture helpers; it adds no testing framework or package. Fixture-only output must not be presented as live-school or PostgreSQL acceptance.
