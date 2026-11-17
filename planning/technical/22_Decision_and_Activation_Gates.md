# 22 — Remaining decisions and activation gates

13 October 2026 · Completion boundary for the all-module technical plan.

## What is complete and what cannot be inferred

Documents 19–21 and the machine-readable contracts now specify the target module inventory, record/field types, API methods/allowlists, UI actions/states, field permissions, JSON grammar, workflow edges, transaction/retry/recovery rules and deterministic acceptance examples. The builder and validator make these artifacts reviewable and reproducible. The implementation overlay is proposed technical direction; no software, providers or production policies are created.

D01–D32 were explicitly open. This work supplies implementation defaults and gates, not fictitious named approvers, prices, provider credentials, custody evidence, health procedures, statutory rules or retention durations. Implementation may start against synthetic fixtures; dependent real-data/financial/safety/commercial flows remain disabled until their gate is approved. Independent ready modules need not wait for all later-module decisions.

| Gate | Decisions / accountable role | Concrete record required | Blocks |
|---|---|---|---|
| Pilot boundary | D01–D03, D18, D20 / product, school and delivery owner | Geography/profile, first-stage scope, system authority, named owner/backups/capacity and priorities | Production onboarding and delivery commitments |
| Access and family authority | D04–D05, D10, D17, D23 / security, registrar, safeguarding and finance | Identity/recovery provider, accepted guardian evidence, overlap/transfer policy, self-approval exceptions, payer liability/visibility | Family activation, privilege grants and real placement exceptions |
| School money | D06–D08 / qualified finance and merchant owner | Currency/rounding/proration/concession/refund/late-post examples, provider/merchant responsibility, sandbox callbacks/lookups/reconciliation | Real charge posting, collection/refund and financial export claims |
| Academics and UX | D09, D13, D24 / academic and product/pilot representatives | Approved grading/missing/rounding examples, report layouts, progression rules, languages/devices/accessibility and timetable capacity rules | Real result/progression publishing and supported UX commitments |
| Privacy and care | D11–D12, D26 / data owner, safeguarding/health reviewer | Collection purpose, residency, retention triggers/durations/holds; verified pickup/care/dietary/boarding and outage procedures | Real sensitive data/publication and safety-service activation |
| Commercial/debt policy | D15, D21–D22, D31 / commercial, principal, finance/data reviewer | Prices/terms/meter units/timezone, notice/grace/archive/run-off dates, protected parent actions, export/closure retention | Sale, automatic billing/arrears restriction and closure enforcement |
| Enterprise/integration | D16, D19, D29–D30 / source data, integration/security/operations owner | Migration reconciliation, per-field source authority, sync/SSO freshness, device trust/expiry and provider exit | Cutover, external sync/SSO and offline activation |
| Procurement/payroll/accounting | D25, D27–D28 / procurement/HR/qualified accounting owner | Stock units/valuation/returns, payroll employment/tax/bank rules, posting/period mappings and FX/report boundaries | Real stock commerce, payroll disbursement and accounting/consolidation claims |
| Operating readiness | D14, D32 / engineering/security/operations/governance | Runtime/provider choices, threat model, support coverage/runbooks, backup/key/current-revocation recovery plan and achieved load/restore evidence | Production rollout and reliability claims |

## Decision record format and change rule

Record decision ID, selected option, rejected alternatives, policy version, rationale, named approver/date, scope, effective date, evidence/examples and revisit trigger. A policy_versions/workflow record may hold the approved decision and restricted evidence object. Its approval binds exact content_version. Source policy records and schema/API/UI versions are pinned for rollout; new sensitive permissions do not automatically enter existing role bundles.

Material change reviews affected schema, APIs, field grants, UI actions, event/adapter compatibility, retention and acceptance. Expand schema → backfill tenant-scoped → validate → activate new clients/workers → remove obsolete fields later. Unknown payload versions fail safely. Rollback never erases subsequent money or issued documents; corrections move forward.

## Per-module implementation and activation checklist

1. Select feature stage and pin generated contract version; root/child ownership and optional dependencies are explicit.
2. Implement migrations and enforced constraints, owner commands, scoped permissions, API/UI and provider fixtures.
3. Validate contract structure; then run migration/OpenAPI tooling, domain/permission/concurrency checks and module acceptance in the selected runtime.
4. Obtain only the gate approvals applicable to that module; chosen providers must demonstrate signature/replay/lookup/exit behavior before live credentials.
5. Reconcile imports and achieve operating targets; train role-specific users and identify primary/backup support.
6. Record reviewed evidence and activate deliberately. Keep failed/unapproved capabilities disabled with an understandable alternate workflow.

The technical planning work is complete as a proposed all-target baseline. Blanket production readiness is not asserted. Remaining activation approvals and runtime evidence are explicit requirements, not omissions to hide by marking every decision approved.
