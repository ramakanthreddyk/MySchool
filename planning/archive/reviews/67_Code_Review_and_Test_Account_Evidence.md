# Code review and test-account evidence — 2026-10-26

> Historical review. Counts, test results and next steps below describe the dated checkpoint. Use [STATUS](../../../STATUS.md) for current work and the [documentation map](../../README.md) for retained specifications.

## Scope and environment

Reviewed executable authentication/startup, session and access boundaries, frontend context/routing, family projections, canonical permission definitions and the existing test coverage. Ran the automated suite and additional HTTP/SQL/browser probes with isolated signed test identities. Synthetic test users, roles, policies and guardian proofs remained inside PGlite; no fixture identity or school record was installed in Railway. The live localhost service was checked anonymously.

This is a review, not acceptance of all 24 target groups. No application source, migration SQL, contract definition or task status was changed.

## Findings, in priority order

### R1 — P1 — Requested username/password sign-in is unimplemented

`backend/auth/config.mjs:18` requires the OIDC fields and returns `null` when none are present. `backend/start.mjs:31` installs authentication only when this configuration exists. There is no local-password verifier, credential table, bootstrap implementation or password login route. Document 66 is an architecture proposal only.

Observed live: `/health/ready` returns 200; `/auth/status` returns `{"enabled":false}`; `/api/v1/me` returns 401. Both desktop and phone show the unavailable-sign-in message with a hidden sign-in button. Ordinary username/password test credentials cannot be used with the current implementation. The signed OIDC fixtures exercise the implemented authentication flow only.

### R2 — P1 — Authorized family attendance and results requests fail with SQL 42703

`database/migrations/0047_guardian_attendance_history.sql:32` and `database/migrations/0048_guardian_results_history.sql:33` both query `section.school_id`. The actual `sections` table declared in migration 0010 has no such column. Applying these PL/pgSQL definitions does not execute their deferred queries, so migration tests alone miss the defect.

Reproduced with a signed test parent, a visible child, current academic/attendance purpose grants and actual portal permissions. `children()` successfully returns that child; both `attendance()` and `results()` then raise `42703: column section.school_id does not exist`. Their actual HTTP endpoints return 503 `UNAVAILABLE`.

Fix through a new forward migration that resolves school through the existing section-parent relationships. Preserve published 0047–0048. Add direct authorized-positive SQL/API coverage for both read functions.

### R3 — P2 — Family-history deep links do not restore organisation context

`frontend/app.js:56` restores context only for generated setup routes and `/tenants/{tenantId}/select-school`. The attendance/results routes in `frontend/family-routing.js` contain only the child ID, and are excluded from that restoration. `mountFamilyPortal` receives its initial child only after the user manually chooses an organisation.

Reproduced at desktop and 360px phone width with an actual signed family cookie. Selecting the organisation renders the authorized child. Loading/reloading either `/family/children/{id}/attendance` or `/family/children/{id}/results` instead shows “Choose your organisation” and zero family regions. Clicking the organisation restores the view.

Resolve organisation ownership through a reviewed canonical route/context contract, without guessing the first available organisation or widening child access. Cover direct navigation, reload, back/forward and multiple memberships.

### R4 — P2 — Canonical RBAC definition fails both structural release validators

`planning/contracts/operations.json:70969` declares `object_uploads.view.restricted` with `roles: []` and no eligible `principal_types`. This fails the requirements in `Validate-Implementation-Contracts.cjs:28` and `Validate-Delivery-Plan.cjs:74`.

Observed errors:

```text
Permission has no eligible role/principal policy object_uploads.view.restricted
Empty RBAC/principal policy object_uploads.view.restricted
```

Repair the owning canonical builder/definition with an explicitly reviewed eligibility contract; eligibility still must not assign a runtime role or approve policy. Regenerate and review the exact delta before rerunning the validators.

## Verification

| Check | Observed result |
| --- | --- |
| Serial automated suite, all `tests/*.test.mjs` | 144 passed, 0 failed, exit 0; 234.3 seconds |
| Existing sequential browser suite | All 15 scenarios report passing assertions, 0 failed; 261.8 seconds. Execution tool reports exit -1, so clean full-run termination remains unconfirmed |
| Focused browser rerun, login and student registry | 2 passed, 0 failed; supervising process records child exit 0, no signal; execution tool also exits 0 |
| Independent OpenAPI parser | Passed |
| Implementation-contract validator | Failed: R4 |
| Delivery-plan validator | Failed: R4 |
| Project-brain validator | Failed: 11 contract hashes differ from the saved reviewed snapshot |
| Additional signed-parent probes | Reproduced R2 and R3 on desktop and phone |
| Live local shell | Frontend 200, backend live/ready 200, authentication disabled, anonymous account 401 |
| Inventory, read without regeneration | 92/304 tables; 134/1,198 counted operations |

The abnormal full-browser exit was not reproduced by a supervised rerun of login plus the last registry scenario: both passed, and both the child and supervisor exited 0. This does not establish why the original full-run tool result was -1. Retain that discrepancy as an unresolved runner observation.

The reviewed snapshot was intentionally not refreshed: its hash drift requires review of the exact outstanding contract delta. A passing OpenAPI parser does not imply the RBAC or delivery gates pass. The current feature-audit generator also contains historical “no tests since 0047–0048” and “code-only development” wording; those statements no longer describe the observed test or Railway-smoke history. No generated inventory was rewritten during this review.

The application, tests, scripts, package files and contract/task specifications remained unchanged during verification: 312 files, combined SHA-256 `af8329f2a70c2c0d436e26bb0becc8efaeca75dc8908a6f59c1f08b0079d3b41`.

## Reproduction artifacts

- [Isolated review probes](../../brain/evidence/review-2026-10-26-probes.mjs): run from the repository root with `node planning/brain/evidence/review-2026-10-26-probes.mjs`. The live-shell subcheck expects the already-running localhost frontend.
- [Phone live shell](../../brain/evidence/review-2026-10-26-phone-live-shell.png).
- [Desktop results deep link](../../brain/evidence/review-2026-10-26-desktop-results-deep-link.png).
- Additional desktop/phone attendance and results deep-link screenshots use the same `review-2026-10-26-` prefix in `planning/brain/evidence/`.

The probe prints expected defects and exits successfully after collecting evidence; exit 0 from that diagnostic does not mean those product paths passed. Real PostgreSQL concurrency, verified production TLS/restore, a real identity provider and complete school-to-parent acceptance remain separate open checks.
