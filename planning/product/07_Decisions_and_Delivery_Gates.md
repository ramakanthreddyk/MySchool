# 07 — Decisions and delivery gates

## Decision register

All entries are open unless approved in a dated decision record. Role names below need named individuals before planning sign-off. Approval is a planning decision, not an instruction to deploy or implement.

The full end-state roadmap and additional decisions D21–D32 are in [document 15](15_End_State_Roadmap_and_Traceability.md). The gates below retain the original pilot focus; that document adds advanced-module, steady-operation and closure gates.

| ID | Decision | Proposed direction | Accountable role | Blocks |
|---|---|---|---|---|
| D01 | Pilot geography, school type, board and scale | One pilot school profile and calendar | Product owner + pilot principal | Detailed workflows, legal/provider review |
| D02 | Release-one scope and exclusions | R1A–C catalogue | Product owner | Estimates, staffing and delivery commitments |
| D03 | Existing ERP versus replacement | Standalone pilot unless a connector is essential | Pilot data owner | Record authority, migration, connector design |
| D04 | Login, MFA, account recovery and student access | Maintained identity system; privileged MFA | Security/product lead | Access specification |
| D05 | Guardian proof, dispute and restrictions | School-reviewed independent child grants | Safeguarding/registrar lead | Family activation |
| D06 | Fees versus full accounting | R1 receivables + reviewed accounting export | School finance lead | Financial schema/flows |
| D07 | Provider/merchant/cash/refund responsibility | School merchant; one provider | Finance + commercial lead | Payment contract |
| D08 | Concession, rounding, late fee, proration, chargeback and period rules | Explicit versioned policies | Finance lead | Financial acceptance examples |
| D09 | Assessment, progression and report formats | One validated scheme/report family | Academic lead | Assessment and rollover |
| D10 | Capacity, parallel programmes and transfer policy | Explicit exceptions and dated placement | Registrar/academic lead | Enrolment contracts |
| D11 | Privacy, residency, retention and consent | Category-specific policies | Data owner + qualified reviewer | Data collection/publication |
| D12 | Health/emergency scope and offline contingencies | Assess pilot safety workflows first | Principal + safeguarding lead | Pilot scope and outage runbooks |
| D13 | Languages, accessibility, devices and connectivity | Mobile family access; online R1 writes | Product + pilot users | UX acceptance |
| D14 | Hosting/runtime and recovery/capacity targets | Modular monolith; validate document 06 targets | Engineering/operations lead | Infrastructure plan and estimates |
| D15 | Pricing, limits, grace and historical access | Capability-based archive and metered evidence | Commercial/product owner | Entitlement contract |
| D16 | Integration revocation/freshness and field ownership | One-way authority per category | Integration + school data owner | Connector commitments |
| D17 | Approval exceptions for small schools | Explicit compensating oversight if needed | Governance/finance lead | Permission matrix |
| D18 | Team capacity, support coverage and training | Commit dates only after scope/capacity review | Delivery/operations owner | Delivery dates and launch |
| D19 | Legacy history and cutover | Reconciled staged import with final delta | School data owner | Migration acceptance |
| D20 | Optional module priorities | Paid demand plus dependency/readiness review | Product owner | R2–R4 scheduling |

Each decision record captures question, considered options, selected policy, rationale, approver/date, affected flows, acceptance examples and revisit trigger. A proposed default is not silently converted into approval.

## Planning gate P0 — pilot and boundary agreement

Deliverables: named pilot profile; release scope; owners; standalone/integration choice; module ownership; known policy constraints; documented assumptions. Exit when D01–03 and ownership boundaries are agreed and stakeholders can explain what R1 will provide.

## Planning gate P1 — release-one domain specification

Deliverables:

- Data dictionary for all R1 records, including constraints and immutable fields.
- Permission catalogue with role/scope/relationship/field/state matrix and denial scenarios.
- Detailed state machines for selected P/M/S flows, including cancellation and correction.
- Approved grading/fee/reference examples and migration mappings.
- Module API/event contracts, transaction boundaries and idempotency/concurrency semantics.

Exit when every R1 feature has authoritative ownership, no unresolved critical policy dependency and reviewable normal/failure examples. Future-module flows, dependencies and policies are planned in documents 08–15; their field/provider contracts are completed before their development.

## Planning gate P2 — operability and pilot agreement

Deliverables: architecture decisions, hosting/capacity assumptions, privacy inventory, threat model, migration/cutover plan, support/runbooks, recovery targets, usability/accessibility requirements and acceptance matrix.

Exit when named school and delivery owners approve measurable pilot criteria, contingency processes, training/onboarding responsibilities and the defect severity policy. Delivery estimates follow this gate; none are promised here.

## Future delivery gates — requirements only

| Gate | Required evidence before advancing |
|---|---|
| R1A foundation | Isolation/access verification; reconciled register migration; attendance and departure flows; staff usability |
| R1B money | Financial policy examples; provider sandbox and failure paths; cash/manual procedures; reconciled trial collections |
| R1C family pilot | Guardian verification; unpublished-data denial; report revisions; current-recipient notices; pilot accessibility |
| Pilot expansion | Restore/load evidence; support readiness; school sign-off; unresolved exceptions within agreed severity limits |
| R2 service/presence | Admission handoff; restricted case routing; consent/publication revocation; domain ownership |
| R3 optional operations | Selected module's detailed schema/flows; dependency lifecycle; stock/capacity/safety failure paths |
| R4 group/enterprise | Cross-school authority; financial boundaries; transfer exchange; connector reconciliation; SSO recovery |

## Dependency and risk register

| Risk | Early mitigation | Trigger to revisit |
|---|---|---|
| Scope exceeds team capacity | Stage R1 and protect exclusions | Additional workflow/provider/board requested |
| Poor legacy data | Early inventory and dry run | Unreconciled balances or disputed guardian data |
| Financial policy ambiguity | Finance-owned examples before schema | Any scenario without agreed posting/correction treatment |
| Misassigned family/staff access | Verified relationships and denial matrix | New household, visiting staff or confidentiality rule |
| Integration conflicts | Per-category authority and quarantine | Bidirectional or near-real-time sync requested |
| Provider dependency/outage | Explicit unknown outcomes and reconciliation | Provider cannot support required queries/retries |
| Consent/publication failure | Approved-copy lifecycle and removal evidence | External publishing/CDN added |
| Capacity/recovery underestimated | Declared load and complete restore rehearsal | Pilot size, object volume or region changes |
| Training/support burden | Role-specific tasks, manuals and owned support | High error/reopen rate in pilot |
| Optional module coupling | Capability/dependency matrix | Deactivation strands unfinished work |

## Canonical documents and completeness

This pack is an expanded product/workflow plan. Documents 09–11 and 14 supply end-state relational, permission, dependency/event and scenario baselines; document 15 tracks canonical specification completion. P1 must complete R1 field/action/provider contracts before development. Later modules already have planned end-state behaviour and require the same specification depth before their own development.

A feature is planned sufficiently only when a reviewer can answer: who initiates it; what authority they need; what owns the records; what changes atomically; what can fail; who resolves failure; how history is corrected; what family/public sees; what happens on revocation/archive; and what evidence proves success.

## Recommended next planning order

1. Resolve pilot and release boundaries (P0).
2. Validate guardian/enrolment and finance policies with accountable school roles.
3. Detail R1 state machines, data and permissions; walk realistic end-to-end examples.
4. Finalise migration, identity/provider contracts and operational requirements.
5. Review the acceptance matrix and planning gates with pilot users.
6. Estimate only the approved scope; keep implementation outside this planning task.
