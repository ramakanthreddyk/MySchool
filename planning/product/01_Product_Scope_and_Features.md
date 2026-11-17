# 01 — Product scope and feature catalogue

## Customer profiles

| Profile | Primary need | Planning implication |
|---|---|---|
| Single school replacing spreadsheets | Reliable daily operations and family access | Migration, understandable workflows and staff training are essential |
| School group | Shared governance with school-level autonomy | Separate calendars, scoped administration and explicit financial boundaries |
| School retaining another ERP | Selected modules and controlled synchronisation | Record authority and connector support must be agreed before sale |
| School buying digital presence | Admissions, website and approved content | Requires foundation-lite setup; no assumption of full fee or academic adoption |

**Proposed default:** pilot one school within a tenant, one agreed curriculum/calendar, one operating currency per accounting entity, one supported payment provider and one primary interface language. Architecture supports multiple schools; production readiness for group workflows is a later gate. A second synthetic tenant is mandatory for isolation verification.

**Decision required:** geography, school age ranges, board, language, school size, accessibility needs and existing systems. No provider, tax rule or curriculum policy is assumed.

## Release boundaries

| Stage | Outcome | Included |
|---|---|---|
| Planning | Validated pilot specification | This pack, decisions, detailed release-one contracts and scenarios |
| R1A — operating foundation | Staff can run student registers and attendance | Setup, identity, access, guardians, enrolments, workforce assignments, attendance, audit, migration/export |
| R1B — financial operations | School can bill, collect and reconcile | Fees, concessions, receipts, allocations, refunds, one payment provider, financial exports |
| R1C — family pilot | Families receive approved information | Family access, basic assessment/report publication, notices, delivery tracking |
| R2 — service and presence | School manages acquisition and parent follow-up | Admissions, cases, meetings, re-enrolment intentions, website, moderated media |
| R3 — selected operations | Additional paid workflows operate safely | Learning, inventory, library, transport, boarding/meals, health, expanded workforce |
| R4 — group and enterprise | Controlled scale and interoperability | Group reporting/transfers, SSO, selected ERP connectors, payroll/accounting if justified |

R1A–R1C are staged pilot increments, not delivery dates. Each must be independently usable with its dependencies. R1 does not claim offline write support, universal report formats or a full general ledger. Critical health/contact handling may be added to R1 after safeguarding workflow validation, with explicit restricted access.

The complete target after the pilot is planned in [end-phase flows](12_End_Phase_Feature_Flows.md) and the [end-state roadmap](15_End_State_Roadmap_and_Traceability.md), including steady operation, restructuring and closure. All 24 feature categories have a coverage mapping there; staged delivery does not omit later-module planning.

## Feature catalogue

| ID / category | Features and flows | Owner | Dependencies / target |
|---|---|---|---|
| F01 Governance | Tenant setup, schools, campuses, calendar, entity assignments, ownership recovery | Tenancy | R1A |
| F02 Access | Invitations, login, MFA, memberships, role grants, revocation, access explanation | Identity / Authorisation | F01; R1A |
| F03 Student registry | Student/family records, guardian verification, enrolment, corrections, withdrawal | Students | F01–02; R1A |
| F04 Academic structure | Grades, sections, capacities, terms, dated teaching assignments | Academic structure | F01–03, Workforce; R1A |
| F05 Workforce | Staff profile, employment, substitution, departure and handover | Workforce | F01–02; R1A |
| F06 Attendance | Daily registers, late/leave codes, corrections, missing-register follow-up | Attendance | F03–05; R1A |
| F07 Fees | Schedules, charges, concessions, instalments, balances, disputes | Fees | F03, accounting entity; R1B |
| F08 Payments | Intents, manual receipts, allocations, refunds, settlements, reconciliation | Payments | F07; R1B |
| F09 Assessment and progress | Schemes, attempts, moderation, publication, progression, support observations | Assessment / Progress support | F03–05; limited R1C |
| F10 Documents | Versioned templates, issued report/receipt snapshots, revisions, verification | Documents | Source module; R1B–C |
| F11 Communication | Notices, audience preview, delivery, acknowledgements, urgent-contact escalation | Communication | F02–03, channel provider; R1C |
| F12 Admissions | Enquiry, application, offer, acceptance and enrolment handoff | Admissions | F01–04; R2 |
| F13 Parent service | Cases, assignments, meetings, resolution and re-enrolment intentions | Parent service | F03, F11; R2 |
| F14 Learning | Materials, assignments, submissions, feedback and substitution handoff | Learning | F03–05; R3 |
| F15 Media and website | Upload review, consent, approved publication, revocation, domains | Media / Website | F02, Documents/storage; R2 |
| F16 Procurement and stock | Requisitions, orders, receipt, stock, sales/issue/returns | Procurement / Inventory | Entity, Fees/Payments for sales; R3 |
| F17 Library | Catalogue, copies, loans, renewals, loss/fine review | Library | F03, optional F07; R3 |
| F18 Transport | Routes, assignments, trip rosters, tracking and incidents | Transport | F03, Workforce; R3 |
| F19 Boarding and meals | Bed/meal allocation, rollcall, leave approval and return | Boarding / Meals | F03, optional F07; R3 |
| F20 Restricted health | Allergies, care instructions, incidents, authorised follow-up | Health | F02–03; pilot decision / R3 |
| F21 Payroll and accounting | Payroll runs, liability handoff, journals and period close | Payroll / Accounting | Workforce, financial contracts; R4 |
| F22 Reporting | Operational dashboards, approved exports, freshness and group summaries | Reporting | Owned projections; basic R1 |
| F23 Integrations and migration | Imports, source mappings, connectors, reconciliation, exports | Integration orchestration | Owner APIs; imports R1, connectors R4 |
| F24 Commercial platform | Plan versions, scoped entitlements, metering, grace, archive, cancellation | Entitlements / Platform billing | Tenancy; R1 |

## Scope controls

Each release feature must have a validated user flow, record owner and acceptance scenarios. Optional dependencies must have fallback behaviour: library can record a fine recommendation without a Fees entitlement; a school can use Communication without Assessment; public admissions do not require enrolled student records.

Never infer that buying a module authorises private information. Commercial limits need grace and operational continuity rules. New requests enter a prioritised backlog with their impact on migration, training, support and dependencies.

## Pilot success measures

Agree targets before pilot entry: register completion, unresolved payment exceptions, migration reconciliation, successful family activation, report-publication accuracy, task completion time and support burden. Record denominators and measurement windows. These are operational measures; no student outcome improvement is promised by software adoption alone.
