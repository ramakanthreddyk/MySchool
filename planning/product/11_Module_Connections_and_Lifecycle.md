# 11 — Module connections, events and lifecycle

## Connection rules

H = hard capability dependency; O = optional integration; C = continuity/run-off dependency after new writes stop. Foundation components are shared infrastructure, not automatic user grants. A sales bundle must resolve H dependencies before activation. Existing C obligations must be resolved before archival.

| Module | H dependencies | O integrations | C / disable behaviour |
|---|---|---|---|
| Identity/Authorisation/Tenancy | Managed foundation and audit | SSO, commercial governance | Cannot remove while tenant/service exists; maintain revocation/recovery |
| Student registry | Foundation, academic structure for enrolment | Admissions, integrations | Historical enrolments/grants needed by consumers; restrict new registry work rather than deleting |
| Academic structure | Foundation, Workforce relationship for teaching | Curriculum/Learning | Cannot detach active placement/assignment references |
| Workforce | Foundation | Payroll, leave, assets | Finish departure/handover and revoke assignments |
| Academics | Registry/structure/assignments | Assessment, Learning | Preserve curriculum/timetable versions; consumers use snapshots |
| Attendance | Registry/structure/assignments | Communication, Health, Transport | Complete open registers; alternate attendance procedure before stop |
| Assessment | Registry/structure/assignments, Documents for issued reports | Progress support, Communication, Accounting export if applicable | Finish approved publication/correction; preserve attempts and issued results |
| Progress support | Registry, restricted authorisation | Assessment, Health, Parent service | Handover open plans; maintain confidentiality/history |
| Fees | Registry or approved minimal liable-party capability, entity registry | Admissions, Library, Inventory, services, Accounting | Balance/adjustment history remains; outstanding liabilities block unplanned full removal |
| Payments | Fees obligations for school collections, merchant config, receipt issuance | Accounting, Communication | Verify late events, refund and reconcile prior money; cannot disable ingress blindly |
| Communication | Foundation, verified recipient/contact registry or approved prospect contact | All operational modules | Stop optional campaigns; deliver mandatory transaction/security/closure notices through continuity channel |
| Parent service | Registry/guardian authority | Communication, Learning, Health specialist routing | Resolve/handover cases and commitments; keep grievance path |
| Admissions | Foundation-lite, target academic structure for offers; Students for handoff | Payments via Fees for deposits, Communication, Website | Stop new offers, finish accepted-offer obligations; prospect-only enquiries may remain independent |
| Learning | Registry/structure/assignments/storage | Assessment, Communication | Finish current submissions/feedback to communicated cutoff |
| Media | Foundation/storage/consent authority; registry if identifying students | Website, Communication, Learning | Keep consent removal/retention/exports; stop new publication |
| Website | Foundation-lite, approved public publishing | Media, Admissions, Communication | Disable forms/jobs deliberately; domain/export/redirect handover |
| Procurement | Foundation/entity/supplier authority | Inventory, Accounting, budget workflows | Existing committed deliveries/invoices must be reconciled |
| Inventory | Foundation/items/locations | Procurement, Fees/Payments, academic materials | Fulfil/cancel reservations/orders; returns/counts retained |
| Library | Registry/staff borrower identity, copy ledger | Fees for fines, Communication | Recover/transfer loans; fines retain source identity |
| Transport | Registry/staff service assignments, vehicle/route capacity | Fees, GPS, Communication, Health instructions | Active trips/handover finish; tracking provider not required for safe manual roster fallback |
| Boarding | Registry, assigned wardens, bed capacity | Fees, Meals, Communication, Health | Current residents/leave plans handed over; no unreviewed stop |
| Meals | Participant identity, dietary safety contract where applicable | Fees, Boarding, Inventory | Honour/handover accepted orders and essential provision |
| Health | Registry, specialist/operational field permissions | All safety consumers, Parent service | Preserve verified instructions; handover active care responsibilities |
| Payroll | Workforce, entity/pay rules and restricted roles | Accounting, external disbursement provider | Complete approved runs and liabilities; no new run when restricted |
| Accounting | Entity/period/chart definitions | Fees, Payments, Procurement, Payroll | Sources may use reviewed export adapter instead; closed history and final adjustments retained |
| Documents | Foundation/storage/templates, approved source snapshot | All issuing domains | Historical read/verification persists independently of live module writes |
| Reporting | Foundation and approved owner projections | Every purchased module | Dataset permissions, freshness, history/export retained |
| Integrations | Foundation/scoped principal and selected owner capabilities | ERP/SSO/providers | Run-off, authority restrictions, reconciliation and credential removal |
| Platform billing/Entitlements | Foundation/contract capability catalogue | All module meters | Own school subscription only; cannot rewrite student obligations |

Foundation-lite and operational foundation are different capability bundles. No public-site purchase implicitly activates private student records. A standalone purchased module may use a minimal registry/assignment package, but those capabilities must be explicit and priced, not hidden hard dependencies.

## Cross-module command and event catalogue

| Producer / command | Synchronous invariant | Subsequent consumers | Failure/replay rule |
|---|---|---|---|
| Students enrol/apply placement | Enrolment + capacity + outbox | Attendance roster, teaching access review, fee/service/material suggestions | Suggestions do not automatically charge; replay keyed by enrolment version |
| Workforce end employment | Employment/assignment/access revocation boundary | Handover, learning/case task owners, rosters | Revocation does not wait for event; handover remains until acknowledged |
| Students revoke guardian grant | Grant/version update | Pending messages, document access, consent review | Current reads deny immediately; downstream cleanup tracked |
| Assessment publish/correct | Approved immutable publication + outbox | Documents, family projections, Communication | Unique publication/version; missing render/delivery stays visible |
| Fees apply adjustment | Approved posted adjustment/balance invariant | Payment eligibility, reminders, restriction review, Accounting adapter | No duplicate adjustment; restrictions re-evaluate current state |
| Payments confirm verified money | Dedup provider source + money/allocation limits | Receipt issuance, reminders, Accounting, reconciliation | Unknown allocation becomes case; confirmed money not lost |
| Payments receive refund/settlement outcome | Verify provider/merchant/source and state | Fees balance consequences, Accounting, notifications | Ordered aggregate/version rules; late/out-of-order event reconciled |
| Inventory accept receipt/fulfilment | Source quantity/stock/reservation transaction | Procurement status, Fees sale obligation, customer notice | Fees charge creation uses unique fulfilment/order source contract |
| Media revoke public use | Revocation/version and removal tasks | Website, derivatives, controlled CDN/cache | Repeat removal harmless; failures escalate until resolved |
| Commercial change contract | Approved contract + entitlement version + billing evidence | Module gates, job scheduler, metering | Monetary payment event alone does not choose plan scope |
| Service eligibility change | Reviewed restriction/current balance version | Transport/meal/order future eligibility | Active safety duties continue; downstream state receives latest version only |
| Integration import/reconcile | Owner validation/source key | Owner's standard events | No alternate silent write path or replayed outbound sync loop |

Event envelope adds aggregate_sequence, effective_at where relevant, causation_id, source_reference and privacy classification to the blueprint fields. Consumers reject stale state updates but retain evidence; gaps trigger recovery rather than guessing. Events contain minimal identifiers/state and consumers fetch authorised current detail, not broad confidential snapshots.

Contract catalogue must define ownership, input/output, permissions/principal, transactional boundary, idempotency namespace/retention, version ordering, error taxonomy and run-off eligibility for every command above. Provider-specific contracts remain adapters with validated signature/replay rules, not invented universal webhook formats.

## Activation, disable and recovery flow

1. Request scoped capability change; check purchase authority separately from operational permission.
2. Preview H dependencies, C obligations, O fallbacks, usage/cost and affected schools/users/jobs.
3. Validate schema/data/configuration and policy compatibility; select handover and run-off owners.
4. Approve effective date/version; execute capability transition atomically with the decision record.
5. Stop initiating disallowed work, recheck queued jobs and keep allowed obligated outcomes.
6. Monitor incomplete work, archive projection freshness and affected-user notices.
7. On reactivation, reconcile current source/entitlement/relationship state before reopening writes. Preview catch-up instead of replaying every missed notice/charge.

Explicit delete is a separate retention/closure process. Removing a module entitlement never cascades delete into domain records, objects or issued documents.

## Minimum fallback behaviours

- Communication unavailable: source command still commits; show undelivered notice and alternate contact task. Mandatory notices use an approved continuity route with audit and cost accounting.
- Accounting absent: export reviewed school financial evidence; do not claim automatic ledger posting.
- Fees absent: nonfinancial library/service functions continue; fine/deposit/sale collection cannot pretend to be available. Use an explicitly reviewed external financial handoff if contracted.
- GPS absent: display untracked/stale status and use current trip manifest and operational contact process.
- Website absent: no public publication; private approved media remains private.
- Assessment absent: Attendance and Learning can operate on foundation assignments; no fabricated report results.
- Registry authority external: local mapped records must still support scoped relationships/history; source outage and urgent revocation need clear limits and manual controls.

## Cross-module configuration edge cases

Moving schools/campuses, new calendar, entity replacement, curriculum version changes, academic-year corrections and shared staff assignments all require an impact preview. Historical projections retain original source context; new effective configuration does not rewrite receipts, reports, service invoices or teacher authorship. Unresolved dependency prevents new activation/disable from completing and creates an accountable case rather than a partially hidden state.
