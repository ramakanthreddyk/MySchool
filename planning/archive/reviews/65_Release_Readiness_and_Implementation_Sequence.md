# Release readiness and implementation sequence

> Historical review. Counts, test results and next steps below describe the dated checkpoint. Use [STATUS](../../../STATUS.md) for current work and the [documentation map](../../README.md) for retained specifications.

## Current source overlay - 2026-10-27

Current source has 56 numbered migrations and inventory of 99/311 target table declarations and 143/1,207 operations; these are not acceptance counts. Railway's last verified state is 51 migrations. Source migrations 0052–0056 have not been applied there. The 0055 history projection fix and tenant-aware family refresh path pass focused signed-family and desktop/phone browser checks. Migration 0056 is the school local-account issue migration; the runtime manifest now matches all 56 files and migrated tables. Full suites remain to be rerun. This overlay supersedes older source-count and migration-count statements below. Do not apply remotely without explicit authorization.

## Purpose

This is the executable continuation plan following the 2026-10-25 whole-project review. It distinguishes a locally tested partial application from a deployable school system. It does not authorise a real database, provider, or production deployment.

## Current facts

- The migration runner discovers and applies all numbered SQL migrations in order and checks published-file hashes.
- The repository currently has 51 migrations and 92 of 304 target table declarations; 134 of 1,198 target operations are implemented. These counts are inventory, not acceptance.
- Local browser coverage is 15 responsive desktop/phone journeys. PGlite is useful regression evidence, but is not PostgreSQL 16 multi-connection, backup/restore, TLS, or provider evidence.
- The new India admissions-consent storage/owner remains private and unmounted. It must not be represented as a usable enrolment or public admissions flow.

## Gate 0 — restore trustworthy local evidence

1. Keep `access-runtime.json` in exact migration-list parity with `database/migrations` and make upgrade tests derive the current migration count.
2. Add focused SQL and owner tests for migrations 0049–0051, including RLS, immutable evidence source, clean-scan requirements, idempotency, version conflicts, withdrawal, and denial without the independently approved India policy.
3. Wire no route or UI until the restricted upload transport has a reviewed consent-evidence source branch and the owner has create, attach, verify, withdraw and narrowly scoped read semantics.
4. Run the complete automated suite, contract parser, implementation/delivery validators, plan audit, and sequential browser suite after each bounded slice. Record only observed results.

**Exit evidence:** all local checks green; no stale migration counts or manifest drift; no new admission collection route.

**Current runner note:** the focused Gate 0 regression, parser and structural checks pass. The complete serial suite was rerun on 2026-10-25 using Node's compact streaming reporter and completed with exit code 0. The prior no-output attempt was buffering through the output pipeline, not a demonstrated test hang. Keep the compact reporter for future long local runs; this still does not replace real PostgreSQL/provider/deployment acceptance.

## Gate 1 — complete the guarded admissions prerequisite chain

1. Review and implement the dedicated consent-evidence owner tests and restricted transport linkage.
   The existing object transport is guardian-specific; design a dedicated admissions source-authority/profile adapter before adding its owner type.
2. Add the missing authenticated owner transport only after canonical OpenAPI, route, RBAC, receipt, audit/event and field-projection contracts are updated together.
3. Implement legal-hold and retention execution owners before any enquiry redaction/deletion.
4. Implement staff-only admissions enquiry commands and responsive staff UI only after consent, retention, hold, scope and policy checks are executable. No public applicant collection is in scope.

**Exit evidence:** end-to-end isolated staff-only enquiry flow with current consent/policy/hold/retention denials and browser coverage. This remains local evidence, not legal or provider approval.

## Gate 2 — close the real first-school-to-parent journey

1. Establish real first-time identity/account, contact verification, guardian-link verification and purpose-grant prerequisites; no synthetic fixture step may become production bootstrap.
2. Verify an independently linked guardian can view only their child’s placement, attendance, published results, fees and manual-payment history; revocation must clear private client state.
3. Exercise school setup, staff role assignment, student placement, attendance, results, fees and parent reads as one isolated HTTP/SQL/browser journey.

**Exit evidence:** a documented fresh-school-to-parent journey at desktop and phone width, with current authority and access-loss checks.

## Gate 3 — deployment acceptance (only after Gates 0–2)

1. Provision an existing dedicated PostgreSQL 16+ database and separate migration/runtime roles. The runtime role must not own application tables or bypass RLS.
2. Apply `npm run db:migrate` once with an explicit backup, migration-log capture, checksum verification and rollback/restore rehearsal. Do not rely on application startup as the first production migration action.
3. Configure exact backend/web origins, HTTPS reverse proxy, secret storage, OIDC provider, callback/logout URIs, reviewed ACR mapping and operational health monitoring.
4. Run real PostgreSQL concurrent-write, readiness, restart, browser, backup/restore and provider login tests in a non-production environment before any production release decision.

**Exit evidence:** environment-specific signed acceptance record. Provider selection and deployment approval remain human/operational decisions, not code defaults.

## Immediate slice

Gate 0 is active. Migration-count and runtime-manifest drift are repaired, with targeted 0049–0051 storage coverage. The private owner now contains a closed withdrawal transition but lacks an isolated full owner-fixture test; add that test for authority loss, version conflict, retry and immutable post-withdrawal state before treating it as accepted. Preserve migrations 0001–0051 exactly; later changes use new forward migrations only.

The separate `admissions.evidence_transport` policy parser/resolver is implemented and unit-tested, with no storage defaults. Next, consume it only in a dedicated admissions source-authority adapter; do not modify generic guardian transport until that adapter's current-authority and replay invariants have tests.

The dedicated source-authority adapter and consent-policy pin checks are isolated-test-covered for stable source identity, stale consent pin, unavailable policy resolution, worker capability and worker school-scope denial. The adapter is dispatched only inside the existing restricted object-transport configuration; a closed source dispatcher now has direct regression coverage for admissions selection, all three guardian branches and unsupported-source denial. Private consent-owner fixtures cover create, attach, independent verify and withdrawal—including current policy/authority/evidence checks, exact replay and terminal state—and corrected both closed-receipt encoding and pre-replay transition ordering. Next: real constrained reservation/upload/scan/download integration review, then retention execution. Do not add a canonical route, typed client or UI until their contracts are reviewed together.
