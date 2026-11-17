# Guardian purposes and children portal — 23 October 2026

Phase 2 implementation slice, not completion of Phase 2.

## Implemented behavior

- Immediate `guardian_access_grants_grant` and `guardian_access_grants_revoke`
  commands, private id/version receipts and generated browser client methods.
- One current organisation safeguarding binding must cover the grant action,
  grant view/restricted fields, account field and actual child/link personal
  access. Related-school hard denials win. Actual MFA, current capabilities
  and an exact trusted principal are required.
- Grant checks exact link/account versions, active parent records, independent
  retained clean evidence and the attributed completed binding/activation
  commands. A deciding user cannot grant their own account access.
- Effective intervals are bounded by policy, membership expiry and inclusive
  school-local link dates. Review dates use the school's calendar timezone.
- Request digests, policy pins, current replay authorization, row versions,
  audit, events, receipt and mutation share a SERIALIZABLE transaction.
- Revocation preserves history and increments access_version. The shared
  invalidation primitive now derives school scope through the actual student,
  correcting its earlier reference to nonexistent guardian_links.school_id.
- `portal_children` resolves current account/purpose source, separately checks
  the guardian/student portal permission and purchased students.students.view
  capability, and returns only id/display_name/school_id. Source-bound paging
  rejects stale context; staff projections and private proof IDs are excluded.
- A responsive inline My children panel loads from the typed client, refreshes
  on focus, clears results on error/access loss and disposes data/requests on
  context change or logout. No new standalone route was introduced.

Attendance and all other portal projections remain unavailable. Purpose
grants confer neither a role/membership nor payer, clinical, pickup or consent
authority. Consent workflows remain separate Phase 2 work.

## Policy contract

Independently approved current school/organisation-scoped
`registry.guardian_purpose` / D11 uses this selected-option profile:

```json
{"schema_version":1,"profile":"guardian_purpose_grant_v1","required_auth":"mfa","purposes":["academic","attendance"],"review_days":7,"maximum_days":30}
```

This is an example shape, not a seeded approval or a recommended business
policy. An authorized reviewer selects the actual purposes and durations.
The closed profile accepts mfa/strong; unique purposes from academic,
attendance, communication, documents and care_summary; review_days 1–90;
maximum_days between review_days and 365. Missing/ambiguous/expired policy
denies the operation. Revoke is immediate and accepts reason only; future
revocation/evidence changes require their own reviewed owner.

## SQL and contract delta

Forward migration 0037 adds three private trusted helpers: exact source locks,
current account source projection and current portal child prerequisites.
They require matching tenant context and are revoked from PUBLIC. Trusted
backend grants add only the necessary function execution, purpose insert
columns, pure payload validation and user status read. No general session
read or identity/membership write is granted. Migrations 0001–0036 are unchanged.

Canonical purpose-grant-contracts.cjs is invoked by Finalize-Delivery-Plan.cjs;
scripts/generate-purpose-contracts.cjs refreshes only its OpenAPI/operations
and closed receipts, preserving task progress. The canonical receipt builder
now includes guardian_access_grants and the previously manual enrolments
profile. The independent schema validator accepts their closed envelopes.
No contract snapshot refresh or domain/provider approval was created.

## Evidence and limits

The focused database owner test uses isolated synthetic prior-proof snapshots
with triggers restored before the commands run. It exercises the real role,
current session, policy, capability, source helpers, RLS, transaction, audit,
events and receipts, but does not prove the preceding upload/invitation/account
review journey. Browser testing injects a small client fixture for the panel;
it does not establish a full provider-to-portal release checkpoint.

Passing checks cover grant/retry/changed input, stale versions, cross-tenant
denial, policy withdrawal, MFA loss, scoped hard denial, inactive-source
withdrawal, outbox rollback, permanent invalidation and separate authenticated
guardian child reads/revocation. HTTP/client tests cover CSRF, cookie/bearer
rejection, body bounds, ETag and stable keys. Desktop/360px-phone browser
checks cover child display, focus revocation refresh, empty results, session
expiry and disposal. Migration/replay/RLS, receipts, readiness and contract
regressions are separate observed checks; no broad task is marked done.

Next: staff purpose selection/revocation controls and bounded list/candidate
owners; full real prior-proof integration; notices authoring/publication and
recipient projections over 0036; admissions/offers, billing and transport.
