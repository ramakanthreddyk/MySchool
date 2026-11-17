# Runtime Validation Report

**Generated**: 2026-10-30T09:24:15+01:00  
**Target**: `C:\Users\r.kowdampalli\Documents\MyProjects\MySchool`

## Summary

| Step | Status | Exit Code | Details |
|---|---|---:|---|
| Startup | PASS | 0 | Normal DB-backed preview started on port 5196 using `.env.runtime`; home and `/config.json` returned HTTP 200. Port 5195 was already occupied and left untouched. |
| Integration | PARTIAL | 0 | Prior focused PGlite/HTTP suites passed: enrolment/Phase 1/setup/school operations 12/12; guardian/link 14/14; setup API 4/4; student registry 8/8. Configured PostgreSQL migration history was verified at 64 migrations, ending at 0064; 9 active users were found. No PostgreSQL business-operation integration journey has run yet. |
| E2E | PARTIAL | 0 | Unauthenticated browser page-load smoke reached the configured DB-backed username/password sign-in page. The user reported they cannot sign in; no account credential was available in `.env.runtime`, and no password attempt or auth bypass was made. Prior isolated Playwright flows passed on desktop and phone. |

**Overall**: NEEDS_SIGNOFF — migration 0064 is applied to the configured test
database and startup is healthy, but authenticated configured-account testing
has not yet been completed.

## Environment and capability evidence

```text
environment:
  docker: UNAVAILABLE — docker info reported that the daemon was not responding
  node: AVAILABLE — v22.20.0
  playwright: CLI UNAVAILABLE — `npx --no-install playwright install --with-deps chromium` exited 1 because `playwright@1.64.1` was not installed
  infra-tier: FALLBACK(embedded/in-memory) — Docker unavailable; integration tests used PGlite
  browser-tier: PRIMARY(Playwright) — existing `playwright-core` with system Chrome ran the browser journeys
startup: PASS — exit_code: 0; `npm run preview:manual` on port 5196; normal backend readiness and frontend HTTP 200
integration: PARTIAL — exit_code: 0 for read-only PostgreSQL preflight; configured database is `railway`, migration history is 64/64 through `0064_school_password_only_enrolment.sql`, active users: 9; business-operation integration remains unverified on PostgreSQL
e2e: UNVERIFIED — exit_code: 0 for unauthenticated page-load smoke only; user could not sign in and authenticated test-account flow has not started
overall: NEEDS_SIGNOFF — DB startup/migration and read-only function verification passed; authenticated configured-account journeys are blocked on test-account login access
```

The configured connection comes from `.env.runtime`; credential values and
full connection URLs are intentionally not recorded. The project identifies
this as its configured test database. Normal startup uses its existing users
and does not create accounts, reset passwords or seed approvals.

## Test evidence

| Command | Result |
|---|---|
| `node --test --test-concurrency=1 tests/enrolment-lifecycle.test.mjs tests/school-erp-phase1.test.mjs tests/setup-ui.test.mjs tests/browser/school-operations.test.mjs` | PASS, exit 0; 12/12 |
| `node --test --test-concurrency=1 tests/guardian-links.test.mjs tests/guardians.test.mjs` | PASS, exit 0; 14/14 |
| `node --test --test-concurrency=1 tests/setup-api.test.mjs` | PASS, exit 0; 4/4 |
| `node --test --test-concurrency=1 tests/students.test.mjs` | PASS, exit 0; 8/8 |
| `node --test --test-concurrency=1 tests/workspace-navigation.test.mjs tests/browser/school-operations.test.mjs` | PASS, exit 0; 4/4 |
| `node --test --test-concurrency=1 tests/browser/local-mfa.test.mjs` | PASS, exit 0; 1/1 |

Initial focused runs exposed test-fixture assumptions that organization-wide
guardian/setup actions could use basic assurance, plus a malformed fixture
statement and a missing setup module profile. Fixtures were corrected to
exercise organization-wide actions with fresh MFA, assert password-only
organization access is denied, and seed the required module profile. The final
commands above passed.

## Scope and known gaps

- Existing automated browser tests use synthetic PGlite fixtures and actual
  loopback HTTP; they do not substitute for the pending authenticated
  configured-account walkthrough.
- Docker was unavailable, so PostgreSQL-specific behavior, concurrency and
  PostgreSQL business-operation behavior and concurrency remain unverified.
  Migration 0064 itself was applied to the configured PostgreSQL test database
  through normal backend startup and migration-history/checksum validation.
- The Playwright CLI installation attempt failed because the CLI package is
  absent. Browser-tier tests still ran with installed `playwright-core` and
  system Chrome.
- Published migrations 0001–0063 remain unchanged.
- The shared browser currently displays the configured preview sign-in page.
  The user reported they cannot sign in, and `.env.runtime` has no test login
  credential. Continue only when an existing test account can authenticate
  directly in the browser; do not request or record the password in chat.
- The full test suite was not run.
