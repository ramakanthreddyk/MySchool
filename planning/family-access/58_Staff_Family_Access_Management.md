# Staff family-access management — 23 October 2026

This continues document 57. Phase 2 remains in progress.

## Implemented

The guardian-link detail screen now includes a Family access section for a
current organisation reviewer with the required account/personal/restricted
permissions and actual MFA. The backend independently enforces the exact
safeguarding binding, capabilities, principal, actual source and current D11
policy. The interface cannot approve a missing policy or give itself a role.

An authorized reviewer can select a currently eligible verified account by
label, choose only policy-permitted purposes, provide a reason, grant access,
review existing grants and revoke them. Uncertain responses retain the exact
request/body/key for retry. Version/policy conflicts require an explicit reload
while retaining the reason. Lost session/authority/context disposes requests,
reasons, choices, labels and saved command state.

`guardian_purpose_context` is a bounded read owner at
`GET /api/v1/tenants/{tenantId}/guardian-links/{id}/purpose-access`. Its private
SQL prerequisite projection is installed in forward migration 0038. It returns
eligible account labels/binding handles, current policy purposes and existing
grant summaries. No user, membership or proof identifiers are returned.
The trusted service rechecks each candidate using the existing exact current
proof source. It returns at most 100 accounts and 100 grants; larger collections
fail closed and need a future paged owner rather than silent truncation.

Grant input supports the verified binding handle as an alternative to the
previous membership input. Exactly one account selector is accepted. The
backend resolves membership under actual guardian/link scope and locks/rechecks
the source. Existing API callers retain their earlier strict input shape;
the screen never asks users to enter identifiers.

## Contract and storage changes

- Canonical purpose-grant-contracts.cjs adds the read operation/closed DTO and
  the mutually exclusive grant input shapes, then the targeted generator
  refreshes OpenAPI/operations/receipts without resetting task progress.
- The typed route/client and inline guardian-link consumer match those shapes.
- Migration 0038 adds only the private, tenant-context-checked projection
  helper. PUBLIC cannot execute it. The trusted evidence role gets explicit
  execution; no general session, identity or membership write is granted.
- Migrations 0001–0037 are unchanged. Existing contracts/snapshot unrelated
  to the reviewed delta were not promoted to approved.
- Explicit runtime inventory: 76 tables, 38 migrations, 87/1161 operations.
  The new read owner adds one operation to the long-range catalogue. Neither
  inventory nor generated specifications establish Phase 2 completion.

## Observed evidence

29 automated tests pass across purpose owner/input/schema/HTTP/client,
independent receipt grammar, migration upgrade/replay/full DDL/RLS, access,
guardian source rules, inventory, backend/readiness and frontend serving.
Independent OpenAPI parsing and implementation contract validation pass.

Two Chrome scenarios pass at desktop and 360px phone. The new staff scenario
uses the real authenticated purpose HTTP/database owner: verified selector,
grant, committed response loss, stable-key retry, stale revocation version,
explicit reload with reason preservation, revoke and current permission-loss
clearing. The existing family panel scenario remains a fixture-client check.
Prior account/link proof snapshots in the isolated test database are synthetic;
their upload/invitation/verification journey is not established by these tests.
No deployed-provider/database acceptance or broad task completion is claimed.

## Remaining Phase 2 work

The prior-proof integration and account renewal journey still need completion
and runtime evidence. Consent is separate from purposes. Attendance and the
other family projections need their reviewed source/publication owners.
Notices still require authoring, audience selection, approval/publication,
recipient reauthorization, acknowledgement and delivery owners over migration
0036. Admissions/applications/offers, billing/fees, transport and other portal
views remain incomplete. Follow dependency order; do not expose those SQL
foundations through unreviewed generic CRUD.
