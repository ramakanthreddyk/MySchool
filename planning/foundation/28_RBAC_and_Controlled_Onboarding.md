# 28 — Scoped access and controlled onboarding

13 October 2026 · Current execution checkpoint; earlier reviews retain their historical counts.

## Implemented

Access context reads current session, membership, active dated role bindings, typed scope, eligible role templates and the explicit permission ceiling. Permission and scope must come from the same binding. Active scoped denials override allows. Field clearance cannot be borrowed from another binding or grant a record by itself. Unknown templates/ceilings/scopes fail closed. Money ceilings use exact decimal strings with a pinned currency.

The reusable authorization primitive requires owner-verified relationship, workflow, policy and operation readiness; these are internal assertions from primary records, never request-body flags. A capability requirement cannot be satisfied by an unrelated school's grant. No school feature endpoint is activated by this scaffold.

Access context returns actor-visible school/entity labels, binding-specific permissions/field clearances/ceilings, scoped denials, effective capability scope and current auth level. Flat keys are advisory; they do not authorize an action across every listed school. Capability projection validates item/contract/billing-account dates/state and non-draft pinned plans. A school-specific item cannot create a tenant-wide grant; closed contracts cannot revive active grants. School scope does not yield accounting entity access automatically.

Responsive web consumes the generated client/context types, displays assigned labels and handles authorized/unauthorized deep links. Current membership and scope recheck after refresh/context change. Stale asynchronous responses cannot repopulate private data after logout.

## Controlled onboarding

`POST /api/v1/platform/organisations/onboard` requires cookie authentication, approved Origin/custom header, idempotency key and the bounded typed request. A narrowly granted SQL owner function independently rechecks a recent strong session, current operations/security operator, active verified owner and independent current security reviewer. Locks serialize command keys and review consumption; session/operator locks guard concurrent revocation. A valid review pins the complete canonical request and expires. Changed-key/body, consumed/expired/mismatched/self reviews, unverified owners and missing authority fail.

Creation of organisation, bounded first-owner membership/role/scope, consumed review and attributed HMAC global audit shares one transaction. Failed audit rolls back the owner effects and review. Same-key replay returns the initial result without another audit or owner. The operator is not impersonated as owner. No capabilities, commercial terms, clinical/salary permissions or platform roles are granted automatically. The owner signs in independently through the existing verified identity link.

The trusted administrator command `npm run db:review-onboarding -- <reviewed-file.json>` imports an **already verified** independent review with request, reviewer UUID, private evidence reference and explicit UTC review/expiry. It does not verify evidence truth or approve a review automatically. Migration credentials and a current security reviewer are required. It creates no user or operator role. Real root operator/account-linking bootstrap remains a separately controlled deployment procedure, not a hidden public endpoint.

The current provider adapter produces basic sessions. Runtime credentials cannot insert/update auth_level; strong provider mapping is deliberately gated until D04/provider selection. Tests use administrator-installed strong fixture evidence only. There is no production fixture or request-header bypass. Strong sessions must be recent (ten minutes) with sufficient remaining lifetime for the short command transaction.

## Migration and traceability

Migrations 0001/0002 are preserved. New 0003/0004 install access/reference tables, permission catalogue, constrained scope shapes, independent reviews, basic-session insertion limits and the controlled owner function. **27 tables are installed**, while the full target contract is **288 tables / 3,305 columns / 959 FKs / 1,723 tasks**. The new onboarding review is global internal verification state; it exposes no generic CRUD.

[access-runtime.json](../contracts/access-runtime.json) records every installed table and eight deferred scope FKs, with exact null-guard and future FK names. Deferred references remain physically NULL and their scope kinds are rejected. Before a later scope is used, install its target module, add the FK, extend/review the typed shape and hierarchy/relationship rules, remove only its named null guard and run adversarial SQL/API tests. Do not silently omit a FK or broaden scope to avoid a dependency.

Supported kinds now: organisation, school, campus and entity. SQL rejects extra/missing scope targets and mismatched campus/school. Full target DDL still creates every target FK in a separate smoke test. Staging is explicit, not a reduction of the end-state contract.

## Evidence and limits

Automated tests cover binding composition, scoped hard denials, template/ceiling/field isolation, exact money/currency bounds, assigned labels, role/membership revocation, scope shape/FK/null guards, capability widening/closed contracts, strong-auth restrictions, independent review, replay, ownership handover and audit rollback. Browser testing covers desktop/360px phone labels, deep-link denial, refresh, revocation and logout using signed identity fixtures.

External PostgreSQL multi-connection/concurrency, actual provider strong-auth mapping, MFA/recovery, school/customer policy approvals, custom roles/delegation, finer scope kinds, guardian relationships, quotas/continuity workflows and independent release review remain pending. Core tasks retain partial evidence/in_progress; no all-module or production completion is asserted.

Next slice: verified school/campus/entity setup and its guarded UI/API, with explicit activation prerequisites, then enrolment and attendance. Use current contracts, task dependencies and the handoff rather than inferring authority from displayed menu keys.
