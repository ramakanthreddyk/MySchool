# 18 — Scope and table-count re-evaluation

> Historical review. Counts, test results and next steps below describe the dated checkpoint. Use [STATUS](../../../STATUS.md) for current work and the [documentation map](../../README.md) for retained specifications.

13 October 2026 · Proposed scope correction; no existing policy approvals or SQL changes.

**Subsequent scope choice:** the user requested a complete plan for all target modules, including later releases. Documents 19–22 and their contracts now define that baseline. The counts and shortlist below remain pilot staging alternatives; they do not exclude future modules from the requested target.

## Revised conclusion

**282 tables are not justified for the proposed single-school pilot.** They describe a multi-tenant, modular school ERP plus a SaaS commercial platform, with independent school/campus/accounting boundaries, retail stock, procurement, payroll, general ledger, transport tracking, boarding, meals, restricted health, learning, admissions, websites and enterprise connectors. That breadth can explain hundreds of relational tables, but this workspace has no validated customer demand or implementation evidence establishing a need for the entire design.

The earlier review was too narrow: it validated the structure and identified integrity gaps without first challenging whether the product should contain those records. Structural correctness does not justify product complexity. The canonical schema should be treated as a **future record inventory**, not an instruction to create all 282 tables before the pilot.

## Where the count comes from

| Area | Existing tables | Pilot treatment |
|---|---:|---|
| Governance, access, students, academic structure, workforce, attendance (F01–F06) | 83 | Keep basic records and safety/access controls; defer generic custom fields, SSO, offline devices, advanced scheduling, leave and lifecycle engines |
| School fees and payments (F07–F08) | 30 | Most survive if full R1B collection/reconciliation remains in scope; instalments and optional-service restrictions can wait |
| Assessment, documents and communication (F09–F11) | 28 | Basic published results, issued documents and targeted notices; defer individual support/observations and public verification |
| Admissions, parent service, learning, media/website, procurement/stock, library, transport, boarding/meals, health, payroll/accounting (F12–F21) | 107 | Defer entire feature groups from the default pilot; health requires the existing safeguarding decision before exclusion |
| Reporting and integrations/infrastructure (F22–F23) | 15 | Use scoped queries/exports and essential durable jobs/events; defer configurable metrics and enterprise sync |
| SaaS billing and entitlements (F24) | 19 | Defer the platform billing engine from a manually operated pilot; subscription sale/enforcement requires its own approved contract |
| **Total** | **282** | **Do not build all of this at once** |

Feature groups mix foundation and later records; their current Fxx labels are insufficient migration boundaries. Optional references also pull future modules into core tables, which is the more important architectural problem than the raw count.

## Concrete pilot candidate

[pilot-scope.json](../../contracts/pilot-scope.json) classifies every current table exactly once. It retains **89 candidate records** and defers **193**. This is a reviewable shortlist of the existing design, not a final physical schema or approved scope.

| Increment | Additional candidate tables | Cumulative including shared support | User outcome |
|---|---:|---:|---|
| Shared support | 10 | 10 | Restricted files, audit-compatible approvals, principals and durable processing |
| R1A | 36 | 46 | Staff, student/guardian records, enrolment and daily attendance |
| R1B | 26 | 72 | Charges, collections, corrections, receipts, refunds and reconciliation |
| R1C | 17 | 89 | Basic assessments, published documents and family notices |

46 is the R1A count **with all ten shared candidates**, including approval and event records that can be introduced incrementally as their operations arrive. It is not a claim that every foundation table is required on day one. For just a register and attendance application, stop at R1A and reduce approval/event machinery further only after reviewing correction and retry requirements. For a fees application, choose R1A+R1B. Full planned R1A–C is a materially larger product than a basic school CRUD app.

The shortlisted 89 preserve the existing R1 money and history depth instead of forcing an arbitrary small number. New durable command records or redesigned relationships may change the final count. Every retained table needs an actual user operation or safety invariant; no table-count target overrides that requirement.

## How to simplify without losing integrity

| Existing design | Proposed pilot simplification | Boundary to preserve |
|---|---|---|
| Self-built identity/session/contact tables | Use a maintained identity provider; keep local users, membership and explicit staff/guardian bindings. Define verified contact ownership and provider mapping. | Revocation, MFA and recovery remain required; avoid a second authentication authority. |
| Generic policies, delegation, support sessions and workflow engine | Keep narrow approval evidence for finance/publication/corrections; define only selected actions and scopes. Consider fixed permission definitions in versioned application configuration. | Do not remove independent approval, its content version, actor or audit trail just to save tables. |
| Student families and aliases, duplicate cases, reservation/lifecycle/rollover engines | Start with student–guardian links and dated enrolments. Household grouping and bulk orchestration need a validated operation before separate persistence. | Sibling isolation, multiple guardians, reviewed duplicate handling and capacity checks still apply. |
| Curriculum/electives/timetables and advanced workforce | Basic year, term, grade, section, subject and dated teaching assignment. | Staff departure, substitute expiry and current-class authority remain explicit. |
| Configurable reports, metric definitions and projections | Fixed authorized queries/views and existing durable export jobs. | Money totals remain authoritative; protect exports and disclose asynchronous status. |
| Complex document/public verification layer | Keep issued snapshots and source versions; authenticated downloads first. Combine request/render tracking with the job system only if publication invariants survive. | Issued receipts/results are immutable and corrections remain discoverable. |
| 19-table SaaS commerce engine | Manual pilot onboarding and invoicing outside the school ledger; only explicit school feature configuration until a sales contract needs automation. | Never confuse subscription debts with student fees. Do not sell automated entitlement/run-off behaviour that has not been implemented. |
| Separate operational exception/task tables for every module | Keep domain-specific finance exceptions where amounts or recovery state matter; use one job failure mechanism for technical retry. | A shared exception log cannot become the authoritative ledger or a generic cross-module write interface. |

Do **not** merge students, guardians and staff into a universal entity; do not combine school payments with platform billing; do not replace charge/allocation/refund/settlement records with one balance column; do not store normal relationships as unbounded JSON. Child rows, many-to-many links, versioned evidence and financial movements often warrant separate tables.

## Dependency changes required before implementation

The proposed 89 are not a directly deployable slice: the current FK graph has ten references from selected tables to deferred tables.

| Core record | Deferred target | Required pilot contract |
|---|---|---|
| `scope_bindings` | `teaching_groups`, `routes`, `boarding_units`, `parent_cases`, `stock_locations`, `handover_tasks` | Pilot scope kinds/columns must contain only implemented targets. Add module-specific scopes through later migrations, without silently widening existing roles. |
| `students.photo_asset_id` | `media_assets` | Remove the optional photo feature, or reference a restricted scanned object directly with a defined download policy. A student portrait does not justify the full media/publication module. |
| `enrolments.source_application_id` | `applications` | Defer the optional reference until Admissions exists; enrolment source/provenance remains recorded safely. |
| `teaching_assignments.teaching_group_id` | `teaching_groups` | Pilot assignments target sections; later teaching-group support uses a compatible migration. |
| `attendance_sessions.teaching_group_id` | `teaching_groups` | Pilot attendance targets sections; add group sessions only with the corresponding workflow. |

Do not pull those modules back into R1 just to satisfy future-facing nullable FKs. Produce a separate pilot database contract with deliberate columns, candidate keys, constraints and access rules. Keep the future inventory for reference; give the pilot contract explicit precedence for pilot migrations.

## Revised stability and delivery recommendation

1. Confirm whether the first product is R1A, R1A+R1B, or full R1A–C using the existing D01/D02 scope gate. No need to decide later modules before completing independent pilot work.
2. Use the candidate manifest as the starting backlog, then derive the pilot field/FK contract. Defer the 193 records rather than implementing dormant tables and generic engines.
3. Apply document 17's relevant integrity findings to that smaller contract. G01's 19-table commercial design is deferred until commercial automation; school/tenant isolation and financial concurrency remain mandatory wherever present.
4. Review a real registrar, teacher, cashier and guardian journey. Require each new table to explain its owner, write operation, relationship/cardinality, history need and invariant. Prefer views/configuration where they answer the requirement without introducing another write lifecycle.
5. Measure stability with isolation, stale-edit, payment race/replay, access revocation and restore evidence for the selected scope. A smaller count improves delivery focus but does not itself prove stability.

## Correction to the previous review

`payment_intents` already contains `payload_hash`. G05 in document 17 previously stated the fingerprint was absent; that was incorrect and has been corrected. The remaining gap is the defined fingerprint algorithm, result/uncertain-commit contract, retention and equivalent guarantees for other commands.
