# 05 — Ownership, access and integration

## Canonical ownership decisions — proposed

This table refines the blueprint's ambiguous boundaries. Modules are logical ownership areas, not a requirement for separate services.

End-state relationships, permissions and connections are refined in [document 09](09_Record_Relationships_and_Invariants.md), [document 10](10_RBAC_and_Policy_Catalogue.md) and [document 11](11_Module_Connections_and_Lifecycle.md). These preserve the ownership principles below.

| Owner | Authoritative records | Boundary |
|---|---|---|
| Tenancy | Organisations, schools, campuses, accounting entity registry and dated assignments | Entity registry is available without a full accounting module |
| Identity | Users, external identities, sessions, login verification | Global login contains no school profile ownership |
| Authorisation | Permissions, roles, role bindings, delegation, policy versions | Relationship facts are supplied by their owner; roles cannot invent them |
| Entitlements | Capability grants, limits, module lifecycle | Platform billing owns contract/invoice truth |
| Academic structure — foundation | Years, terms, programmes, grades, sections, subjects, teaching assignments | Available independently of paid curriculum/Learning |
| Academics — optional | Curriculum versions, subject enrolments, teaching groups, timetables | Depends on structure; cannot own employment |
| Students | Student profiles, families, guardian links/access authority, dated enrolments | No authoritative permanent current class |
| Workforce | Staff profiles, employment, leave and departure tasks | Employment differs from teaching assignments |
| Progress support | Objectives, observations, support plans and selected parent summaries | Explicit module area; restricted evidence is not a generic profile field |
| Attendance / Assessment | Registers and amendments / schemes, attempts, marks, publications, progression decisions | Students applies approved placement changes |
| Fees / Payments | Obligations and adjustments / money, allocations, receipts, refunds, settlements | Shared financial invariants require coordinated commands |
| Documents | Templates, issued snapshots, revision/verification metadata | Source approval remains with owning domain |
| Procurement / Inventory | Suppliers, purchase orders, receipt evidence, invoice matching / items and stock movements | Accepted receipt handoff must be durable and deduplicated |
| Payroll / Accounting | Pay calculations and runs / journals, periods and posting maps | Separate owners even if delivered together |
| Integration orchestration | Connector configuration references, external mappings, sync cursors, reconciliation cases | Writes through owner interfaces; never generic table replication |
| Reporting / Website | Approved projections and report jobs / approved public content | Read consumers, not alternate domain write paths |

Other operational owners follow the feature catalogue. Feature issues must name exactly one command owner and any coordinating workflow owner.

## Data dictionary requirements

For every release-one record define: identifier, tenant/school/entity scope, required fields, data types, status enum, effective dates, timezone meaning, currency, source/provenance, unique keys, relationship constraints, mutable versus immutable fields, retention category and field visibility.

Mandatory invariants include:

- Section belongs to the selected school, year and campus; terms fall inside the correct academic year under explicit overlap rules.
- Enrolment references compatible programme/grade/year/section and dated participation; capacity includes approved reservations under a defined rule.
- Staff assignment is bounded by valid employment or an explicit visiting-staff relationship.
- Guardian access references an authorised relationship to that child, not a family-wide assumption.
- Charge, payment, allocation and refund use a compatible accounting entity and currency; no cross-entity settlement by accident.
- Optional-module reference remains interpretable after archival; published snapshots never require a mutable live source to render history.

Human reference formats, mandatory identifiers and duplicate detection thresholds are pilot decisions. Avoid universal national-ID requirements.

## Permission planning

| Actor | Allowed scope | High-risk controls |
|---|---|---|
| Tenant owner | Governance within tenant | Strong authentication; explicit confidential grants; no last-owner removal |
| School administrator | Assigned school configuration and registers | Cannot widen delegated permission ceiling |
| Teacher/substitute | Effective assigned classes/subjects/tasks | No unrelated student, finance or restricted case access |
| Registrar | Scoped student and guardian administration | Guardian changes and merges reviewed where required |
| Cashier | Entity-scoped collection and receipt | No self-approved concession/refund; salary denied |
| Finance approver | Granted entities and amount limits | Independent approval, evidence and period controls |
| Guardian/student | Verified child/self plus published fields | Relationship restrictions and current eligibility |
| Specialist | Assigned restricted case/care context | Need-to-know field access and access logging |
| Auditor/support | Time-bound purpose scope | Read/export separate; support approval process recorded |

Build a permission matrix by action, record scope, field category, workflow state and relationship. Include list/search/count, attachments, notifications, report jobs and exports, not only detail pages.

**Revocation default:** authoritative membership/relationship/version checks on every protected request; any caching must preserve immediate revocation guarantees for high-risk actions. Previously issued short-lived storage links have bounded remaining exposure. Highly sensitive downloads may require mediated checks instead of bearer URLs; select the mechanism by data category.

Role grants union only within tenant. Applicable hard restrictions deny. Workflow approvals require distinct actors unless an explicitly approved small-school exception defines compensating oversight. An administrator cannot edit a role and use it to evade approval ceilings.

## Feature-policy and entitlement semantics

Policies are typed by setting: inheritable value, most-restrictive restriction or explicit exception-enabled setting. Proposed precedence for inheritable values is tenant → school → campus → grade → role → individual; same-level competing rules must be rejected or resolved by a documented setting-specific rule. Restrictive safety/privacy rules accumulate and cannot be relaxed below their permitted authority.

Each module declares separate capabilities: view history, export, create, edit, approve, publish and run automation. Archive may permit view/export while denying writes and jobs. Entitlement does not grant user permission. Finance collection/refund continuity during grace requires explicit capability rules; do not freeze the school into unresolvable liabilities.

The action-specific nonpayment, restricted continuity and archive exceptions are defined in [document 08](08_Commercial_Plans_and_Nonpayment.md). Parent tuition arrears do not disable school modules. Archived records may still accept approved reconciliation/security outcomes; archive is not a blanket rejection of provider events.

Lifecycle: trial → active → grace → restricted → archived; reactivation validates dependencies, data/schema compatibility and pending jobs before writes resume. Disable preview lists dependencies, unfinished workflows, retained access, billing effects and alternatives. Cancellation includes export, retention deadlines and final closure responsibilities.

## Transactions and events

Use one application transaction for invariants that must either all succeed or all fail, including same-database placement transfer and payment allocation. The orchestrator supplies the transaction boundary; owning services retain write responsibility. No owner commits independently inside an atomic coordinated operation.

Long/provider workflows use durable checkpoints, idempotent commands and explicit compensation. Event contracts specify producer, consumers, schema, privacy classification, ordering, deduplication, replay and version compatibility. Ordering is normally per aggregate, not global. Retries distinguish transient failure from permanent rejection; poison events require an owned resolution case.

Access revocation, fund limits and capacity checks do not depend solely on eventually delivered events. Reporting and notifications can be eventual with declared freshness and pending states.

## ERP source-of-truth matrix — required per connector

| Data | Proposed standalone authority | Existing ERP mode decision |
|---|---|---|
| Student identity/enrolment | Students | External master or platform master; never both by default |
| Staff/employment | Workforce | External source, effective-date and revocation SLA |
| Attendance | Attendance | One authoritative register and correction path |
| Fees/balances | Fees | External ledger or platform ledger; opening balance and adjustment ownership |
| Payment confirmation | Provider plus Payments verified record | Merchant/refund ownership and reconciliation responsibility |
| Marks/results | Assessment | Who approves/publishes and how revisions propagate |
| Consent/guardian restrictions | Students / Media | Verified authority source and urgent restriction propagation |

A connector contract defines authenticated scope, external IDs, mapping version, initial load, incremental cursor, tombstones/end dates, ordering, rate limits, conflict policy and manual recovery. Proposed default is one-way sync by record category. Bidirectional sync requires explicit field ownership and loop prevention.

Imported changes use the same validation as interactive writes. Failures quarantine affected records with explainable errors; never overwrite newer approved data on silent last-write-wins rules. Source deletion becomes a reviewed lifecycle instruction where history must be retained.

**Acceptance:** duplicate source event is harmless; outage resumes from the last confirmed cursor; identifier remapping is reviewed; revoked connector credentials stop use; sync reconciliation can explain counts and totals by source.

## API contract completion

Before development, each release-one operation needs request/response fields, action permission, resource scope, validation, transition rules, idempotency scope/lifetime, concurrency token, errors, audit effects and asynchronous status semantics. Define date/time serialization, money representation, pagination and version deprecation policy consistently. Contracts must not imply that illustrative blueprint endpoints already exist.
