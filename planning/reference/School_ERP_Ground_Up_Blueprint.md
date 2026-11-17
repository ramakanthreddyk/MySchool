# Modular School Platform — Ground-Up Technical Blueprint

Reference only. Start at [STATUS.md](../../STATUS.md).

Version 1.2 · 12 October 2026 · Planning specification, not implemented software

Expanded feature categories, end-to-end flows, ownership clarifications, operational requirements and decision gates are maintained in the [planning pack](../README.md). That pack refines the broad phase sequence below into staged pilot releases and records proposed defaults separately from approved policies. No implementation is included.

The expanded pack also covers the complete target platform, scoped RBAC/relationships, commercial plans, parent arrears versus platform subscription nonpayment, module dependencies/run-off, production operations and closure. Start with its [end-state coverage map](../product/15_End_State_Roadmap_and_Traceability.md) for final-phase planning.

## 1. Product decisions

Build a multi-tenant school platform supporting a single school, school groups, and customers buying only selected modules. Some customers use the platform as their entire digital presence; others integrate with an existing ERP.

Recommended starting architecture: modular monolith, PostgreSQL, private object storage, background workers, and a shared authorisation layer. Keep deployable components few while enforcing module ownership in code. Split services only when measured operational needs justify it.

This is a proposed design based on our discussion. Prices, legal rules, board-specific progression policies, accounting treatment and provider integrations remain validation items. No production technology version or jurisdiction-specific compliance claim is assumed.

Non-negotiable principles:

1. Organisation is the tenant and data ownership boundary. School, campus and accounting entity are separate concepts.
2. Permanent identity is separate from dated participation: enrolment, employment, teaching assignment and guardian access.
3. A module owns its tables and write operations. Other modules use its application interface or events.
4. Roles define actions; scopes, relationships, confidentiality and state constrain access.
5. Subscription entitlements, school feature settings and user authorisation are different checks.
6. Financial postings, published results and issued documents cannot be silently overwritten.
7. Detachable modules retain history and have explicit dependencies and archival behaviour.
8. Every automation must be observable, retryable and safe against duplicate execution.

## 2. Architecture and code segregation

### Runtime components

| Component | Responsibility |
|---|---|
| Web/PWA interfaces | Platform operator, school staff, parent/student, public website |
| API application | Authentication context, authorisation, module commands and queries |
| PostgreSQL | Transactional records, constraints, tenant isolation, outbox |
| Private object storage | Documents, photos, attachments; controlled download links |
| Worker processes | Reminders, imports, exports, report rendering, event consumers |
| Queue | Delivery scheduling and retries; database remains authoritative |
| Cache | Optional performance aid; never authority for ownership or balances |
| Public publishing component | Reads approved public projections only |
| Monitoring | Errors, latency, failed jobs, reconciliation exceptions, tenant-safe metrics |

Repository structure:

```text
apps/
  api/
  worker/
  staff-web/
  family-web/
  public-web/
modules/
  identity/ tenancy/ authorisation/ entitlements/
  students/ academic-structure/ academics/ workforce/ attendance/ assessment/
  progress-support/
  admissions/ fees/ payments/ communication/ parent-service/
  learning/ media/ procurement/ inventory/ library/
  transport/ boarding/ meals/ health/ payroll/ accounting/
  integrations/ platform-billing/
  documents/ website/ reporting/
platform/
  database/ storage/ events/ jobs/ observability/
contracts/
  openapi/ events/ permissions/
tests/
  isolation/ permissions/ scenarios/ integration/
```

Inside each module: domain rules, application services, API adapters, persistence adapters, migrations and tests. Avoid a giant shared business-service folder. Shared infrastructure may contain IDs, pagination and transaction helpers; it must not accumulate school rules.

A cross-module orchestrator coordinates workflows such as transfer or offboarding. It invokes owning modules; it does not edit their tables directly. Reporting may use sanctioned read views/projections, not write through joins.

### Dependency direction

Identity, tenancy, authorisation and entitlements support all modules. Students, academic structure and workforce provide common operational records. Optional modules depend on those foundations. Reporting and website consume approved projections. Foundations must not require transport, hostel or exams to operate.

Each module declares hard dependencies, optional integrations, permission keys, event contracts, settings, usage meters and deactivation policy. Core includes minimal academic structure and enrolment; paid Academics/Learning adds curriculum and teaching workflows.

## 3. Tenant, school and accounting model

| Table | Key fields and rules |
|---|---|
| organisations | id, name, status, region, timezone default |
| schools | tenant_id, id, name, curriculum identity, status |
| campuses | tenant_id, id, school_id, address, timezone |
| accounting_entities | tenant_id, id, legal/accounting identity, currency |
| campus_accounting_assignments | campus, accounting entity, effective dates |
| academic_years | tenant, school, label, dates, status |
| terms | academic year, sequence, dates |
| grades | tenant, school, code, label, progression sequence |
| sections | academic year, grade, campus, label, capacity |
| subjects | tenant, code, name |
| curriculum_versions | school, version, approval state |
| curriculum_subjects | curriculum version, grade, subject, compulsory/elective rules |

A tenant can contain schools following different boards and calendars. Do not assume all schools share academic years or a universal numeric grade system. Pre-primary grades and electives need explicit structures.

An accounting entity may serve multiple campuses; separate schools may use separate entities. Cross-school credit settlement is a financial decision, not an automatic student-transfer side effect.

## 4. Database conventions and isolation

Use UUID identifiers, UTC instants for events, local dates for school-day concepts, fixed-precision money with currency, and integer quantities or appropriate exact decimal precision. Never use floating-point money.

Tenant-owned rows carry tenant_id. Identity login tables are platform-global exceptions with narrowly controlled APIs. School/campus fields apply when ownership genuinely exists at that level; do not put every scope column on every table.

For tenant-owned relationships, use composite references: UNIQUE(tenant_id, id), FOREIGN KEY(tenant_id, student_id) REFERENCES students(tenant_id, id). This prevents a valid student ID from another tenant being attached accidentally. Add equivalent safeguards for school/section consistency.

Use database row-level security as defence in depth:

- Begin a transaction, set validated tenant context transaction-locally, then execute queries.
- Missing context fails closed; pooled connections must not retain context.
- Application DB role is not a table owner, superuser or BYPASSRLS role; use FORCE ROW LEVEL SECURITY where appropriate.
- Migrations use a separate tightly controlled role.
- Worker and reporting operations establish explicit authorised context; there is no routine all-tenant bypass.
- RLS enforces tenant isolation; application rules still enforce class, guardian, sensitive-field and action permissions.

Other conventions:

- Index tenant plus common filters, such as enrolment status/date and invoice due date.
- Unique human references within their proper scope: tenant/school/year admission number, accounting entity receipt series.
- Version columns support optimistic concurrency on mutable workflows.
- Use explicit status transitions; invalid transitions fail.
- End-date historical participation rather than delete it.
- Use soft deletion only where appropriate; it is not a substitute for retention/erasure design.
- Store bounded school-specific extra fields through typed custom-field definitions. Do not put the whole application in JSON blobs or EAV tables.
- Keep migrations additive when possible; backfill before enforcing new constraints.
- Maintain encrypted backups and prove restoration, including object references.

Illustrative membership reference pattern:

```sql
CREATE TABLE tenant_memberships (
  tenant_id uuid NOT NULL,
  id uuid NOT NULL,
  user_id uuid NOT NULL,
  status text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, user_id)
);
```

This is a schema pattern, not a complete migration. Complete DDL must add global user references, validated status values and access policies.

## 5. Identity, authentication and SSO

Prefer a maintained identity provider or authentication library rather than inventing password/session security. Start with verified login methods and MFA for privileged accounts. Enterprise SSO is an optional later entitlement.

| Record | Meaning |
|---|---|
| users | Platform-global login identity; not school profile data |
| external_identities | Provider issuer + subject mapped to user |
| tenant_memberships | Active/suspended/ended participation in organisation |
| sessions | Revocable session, device and authentication context |
| invitations | Tenant-specific, expiring invitation with intended scope |
| sso_connections | Tenant-owned IdP settings and controlled mappings |

Use issuer + subject as external identity keys, not email alone. SSO does not automatically authorise school access. Verified identity must map to a valid membership. Just-in-time provisioning, if enabled, grants only an explicitly configured minimal role.

A parent or visiting teacher can have memberships in multiple tenants with one login. Switching tenant validates membership and establishes a new server-side context. Never combine permissions across tenants. Tokens must not contain long-lived, authoritative permission snapshots; role/membership changes need prompt revocation or version checks.

Protect account linking and recovery. Shared/recycled phone numbers must not auto-link children. School-domain ownership is not sufficient proof to claim a tenant. Have a controlled ownership verification and owner-recovery process.

## 6. Authorisation: RBAC plus scoped relationships

### Records

permissions(key, module, sensitivity); roles(tenant_id, id, name); role_permissions; role_assignments(membership, role, scope, effective dates); guardian_access_grants; teaching_assignments; delegation_grants; policy_versions; approval_authorities.

Scopes can be organisation, school, campus, section, subject assignment, route, hostel or specific record. Use typed scope bindings and validate their references. A free-text scope ID alone is not safe referential integrity.

### Evaluation order

1. Authenticate account and check session validity.
2. Validate active tenant membership.
3. Resolve resource inside that tenant.
4. Determine eligible role grants and effective scopes.
5. Apply relationship requirements and confidential-data restrictions.
6. Check workflow state, time window and approval separation.
7. Check module entitlement and school feature configuration.
8. Authorise fields/actions; log sensitive operations.

Deny by default. Role grants combine inside a tenant; hard restrictions and explicit denies win. Do not implement access as a UI-only hidden button.

### Role templates and segregation

| Role family | Normal grants | Restrictions |
|---|---|---|
| Owner/tenant administrator | Governance, memberships, settings | Confidential data requires explicit grants |
| Principal/academic head | Academic oversight, publication approvals | Scope to assigned schools |
| Teacher/class teacher | Assigned teaching and progress workflows | No unrelated students or payroll |
| Cashier | Collection and receipt operations | No unilateral concession/refund approval |
| Finance controller | Reconciliation and financial approval | Amount and accounting-entity limits |
| HR/payroll | Employment or salary workflows | Separate salary-view permission |
| Librarian/store/transport/warden | Their operational records | Minimal student contact information |
| Health/support staff | Restricted case records | Need-to-know grants and access logging |
| Parent/student | Linked child or self, published records | No staff-only notes |
| Auditor | Read-only scoped evidence | Exports separately authorised |

Permission examples: student.view, student.edit, student.export, assessment.enter, assessment.approve, assessment.publish, fee.charge, payment.record, concession.request, concession.approve, refund.request, refund.approve, media.upload, media.publish_public, role.assign, confidential.health.view.

Role administrators cannot grant outside their delegated permission ceiling or scope. Prevent removing the last valid owner without a replacement. High-risk configuration changes need strong authentication and audit history.

Provide access-preview and explain-access tools. Explain using applied roles/scopes and restrictions without revealing forbidden records.

## 7. Module ownership and main tables

| Module | Owns | Important boundaries |
|---|---|---|
| Students | students, guardians, families, guardian_links, enrolments, lifecycle_requests | Identity is separate from placement; family is tenant-owned |
| Academics | curriculum_versions, subject_enrolments, teaching_groups, teaching_assignments, timetables | Assignments are dated and may span sections |
| Workforce | staff_profiles, employment_periods, leave_requests, offboarding_tasks | Leaving employment is not deleting the user |
| Attendance | sessions, attendance_entries, corrections, absence_followups | Unknown/absent/leave are distinct |
| Assessment | assessment_definitions, components, attempts, marks, moderation, published_results, progression_decisions | Results and progression separate |
| Progress/support | learning_objectives, observations, support_plans, reviews, parent_summaries | Visibility and confidentiality explicit |
| Admissions | enquiries, applications, documents, offers, followups | Accepted application calls Students to enrol |
| Fees | fee_schedules, charges, adjustments, concessions, instalment_agreements | Owns receivables, not gateway transaction truth |
| Payments | payment_intents, payment_transactions, receipts, allocations, refunds, settlements | Signed events, idempotency and reconciliation |
| Communication | notices, audience_snapshots, message_jobs, deliveries, acknowledgements | Delivery is not acknowledgement |
| Parent service | cases, assignments, commitments, resolution_confirmations, meetings, reenrolment_intentions | No speculative withdrawal labels as facts |
| Learning | resources, assignments, submissions, feedback | Version materials; preserve teacher attribution |
| Media | assets, albums, visibility_grants, publication_consents, public_versions | Public access separate from private objects |
| Procurement | requisitions, purchase_orders, goods_receipts, supplier_invoices | Ordering/receiving/invoicing separate |
| Inventory/sales | items, stock_movements, reservations, orders, fulfilments, returns | Loan/issue/sale/procurement distinct |
| Library | titles, copies, loans, renewals, fines | Fines can request Fees charges |
| Transport | vehicles, routes, stops, service_assignments, trip_events | Tracking timestamp/freshness explicit |
| Boarding/meals | beds, allocations, leave, rollcalls, meal_plans, orders | Independent of general enrolment status |
| Health | incidents, allergies, authorised care records, restricted notes | Never a general student profile field dump |
| Payroll/accounting | payroll_runs, salary_lines, journals, journal_lines, reconciliation | Distinguish school money from platform subscription money |
| Documents | templates, issued_documents, revisions, verification_tokens | Published documents are snapshots |
| Website | domains, pages, public_profiles, approved_content_projections | No arbitrary access to private student tables |
| Reporting | approved read models, metric_definitions, report_jobs | Stale projections display freshness |

These are logical tables, not permission to implement all modules at once. Each needs a detailed schema and state machine before coding.

## 8. Critical domain rules

### Student progression and transfer

Do not store current_class as the authoritative permanent student attribute. Determine placement from dated enrolments. Validate overlapping enrolments: allow explicit parallel programmes, reject accidental duplicate placements in the same programme.

Student progress records retain objective, observation, evidence, teacher, date, visibility and publication approval. Parent summaries can reference selected observations without exposing internal notes.

Progression decision: draft → reviewed → approved → applied. Types include promote, repeat, conditional promotion, move down, skip and graduate. Keep assessment attempts and decision versions. A revaluation starts review; it does not silently move a student.

Same-tenant transfer: requested → destination accepted → approved → scheduled → applied. Close old enrolment and create new enrolment atomically when possible. Financial, transport, materials and confidential-access decisions are explicit related tasks. Do not discard original charges or teacher records.

Cross-tenant transfer: source-approved export package → destination review → import → new local enrolment. Use a dedicated transfer exchange; ordinary tenant APIs never browse both tenants. Manifest lists selected records, provenance, consent/authority and destination. No automatic live account or confidential-record access. Credits/debts stay source-owned unless explicitly settled.

### Teacher departure

End employment and assignments on effective dates, revoke access, identify unmarked work, support plans, conversations, approvals and assets, then hand them over. Preserve authorship. Temporary substitution is an assignment, not permission to copy the departed teacher's identity.

### Financial operations

Charges, adjustments, payments, allocations, refunds and settlements are separate records. Persist immutable posting history and use compensating entries for corrections. A posted accounting journal balances debits and credits within its entity/currency.

Prevent payment overallocation and stock overselling through transactions and locking/constraints. Receipt numbering is allocated safely within the relevant entity/series. A successful gateway event is not proof of bank settlement. Refund states include requested, approved, submitted, succeeded and failed; do not mark refunded when only requested.

Gateway webhooks verify signatures against provider requirements, deduplicate provider/event IDs, validate merchant mapping and transaction data, then invoke domain services. Redirect pages cannot declare a payment successful. Schools receive funds through their configured merchant arrangements; platform subscriptions use a separate commercial billing flow.

Reminders recheck outstanding balance and dispute/instalment state immediately before sending. Suppress stale reminders after payment; use deduplication keys and contact/channel rules. Missing identity match becomes a reconciliation case, not an invented allocation.

### Materials and purchases

Version book lists by year/grade/edition. Purchase order, goods receipt and invoice can differ; support partial delivery. Stock movement history is authoritative; cached totals are reconciled. Separate item reservations from fulfilled orders. Grade changes trigger review of required books, not automatic forced purchases.

### Media and publication

Uploads pass type/size validation, malware checks, metadata handling and visibility review. Strip unnecessary location metadata from public images. Use private storage, tenant-aware object keys and short-lived authorised downloads. Public publication creates an approved projection/copy with revocation handling. Restrict tagging and thumbnails as well as originals. No public student gallery by default.

## 9. API contract

Use REST JSON with an OpenAPI contract. Illustrative paths below are proposed, not an existing API.

```text
/api/v1/me
/api/v1/me/memberships
/api/v1/tenants/{tenantId}/schools
/api/v1/tenants/{tenantId}/students
/api/v1/tenants/{tenantId}/students/{id}/enrolments
/api/v1/tenants/{tenantId}/students/{id}/progress
/api/v1/tenants/{tenantId}/teaching-assignments
/api/v1/tenants/{tenantId}/assessments/{id}/attempts
/api/v1/tenants/{tenantId}/result-publications
/api/v1/tenants/{tenantId}/progression-decisions
/api/v1/tenants/{tenantId}/transfer-requests
/api/v1/tenants/{tenantId}/charges
/api/v1/tenants/{tenantId}/payment-intents
/api/v1/tenants/{tenantId}/refund-requests
/api/v1/tenants/{tenantId}/media/upload-requests
/api/v1/tenants/{tenantId}/albums/{id}/publications
/api/v1/tenants/{tenantId}/role-assignments
/api/v1/tenants/{tenantId}/feature-policies
/api/v1/tenants/{tenantId}/usage
/api/v1/tenants/{tenantId}/imports
/api/v1/tenants/{tenantId}/exports
/api/v1/integrations/payments/{provider}/webhooks
```

For approve/publish/apply operations, use explicit commands or transition resources. Do not allow arbitrary PATCH status changes to bypass rules.

API rules:

- Authenticate and authorise each request, including download/export/status polling.
- Validate allowed input fields; no mass assignment of tenant_id, owner or approval state.
- Server derives validated actor/tenant context and object ownership.
- Use cursor pagination, bounded filters and tenant-safe search.
- Use Idempotency-Key for money, admissions, imports and other repeat-sensitive commands; same key with changed payload conflicts.
- Use version/ETag concurrency checks on mutable workflows; stale edits return a conflict.
- Use consistent error codes, correlation IDs and field-level validation without leaking other-tenant existence.
- Long jobs return accepted status and authorised job polling; exports have expiring downloads.
- Rate limits use tenant/user/operation dimensions. Integrations have scoped revocable credentials and no general admin tokens.
- Public forms use abuse controls and can create enquiries only, not enrolments or user roles.

## 10. Events, transactions and jobs

Commit domain changes and outbox records in the same database transaction. Workers publish outbox events; consumers deduplicate through inbox records. Assume at-least-once delivery, not exactly once.

Event envelope: event_id, tenant_id, type/version, aggregate_id, occurred_at, actor/correlation ID, minimal payload. Avoid copying confidential notes into general events.

Example contracts:

| Event | Consumers |
|---|---|
| student.enrolled.v1 | Fees suggestions, attendance roster, notifications |
| enrolment.changed.v1 | Teaching access, transport review, material review |
| staff.assignment_ended.v1 | Access invalidation, task handover |
| assessment.results_published.v1 | Parent notifications, document generation |
| payment.confirmed.v1 | Allocation/receipt workflow, reminder suppression |
| concession.approved.v1 | Fees adjustment |
| media.publication_revoked.v1 | Website removal and cache invalidation |
| subscription.entitlements_changed.v1 | Module access and metering |

Each consumer documents ordering requirements, deduplication keys and failure recovery. Critical atomic work stays synchronous inside a transaction; events handle subsequent side effects. Multi-step workflows store completion/checkpoint state and compensations. Failed jobs go to an operational queue with safe manual retry.

## 11. Commercial model and feature controls

Platform-owned tables: plan_versions, subscription_contracts, subscription_items, entitlement_grants, usage_events, usage_snapshots, platform_invoices and billing_adjustments. Tenant billing accounts belong to commercial operations, not school student-fee tables.

Model entitlements by tenant plus optional school scope. Plans specify included schools/campuses, active-student bands, optional modules, storage and messaging allowances. Prices are versioned; historical invoices retain contracted prices. Discounts and prorations are explicit.

Define active-student billing precisely: recommended count is distinct tenant student IDs with billable active enrolment, excluding draft applicants and alumni. Parallel enrolments count once at tenant scope. Store usage evidence and treatment of grace periods, upgrades, reductions and transfers. Pricing band logic must not infer size from login count.

Meter messages, storage bytes, vehicles or boarders using deduplicated usage events. Provide warnings and estimates before paid overages. Capacity overshoot should not abruptly block essential school operations.

Feature policy hierarchy: tenant default → school → campus → grade/role-specific rule → authorised individual exception. Critical restrictions remain non-overridable at lower levels. Version policy changes and preview their impact.

Module lifecycle: trial → active → grace/restricted → read-only/archive. Deactivation checks dependencies, stops writes/automation and retains authorised history/export. A subscription limit never grants access, and a role grant never bypasses a disabled entitlement.

## 12. Deployment, operations and security

Use separate development, staging and production environments. Production data is not copied into ordinary development. Secrets live in a managed secret store; no credentials in school settings, logs or source.

Use TLS, encrypted managed storage, least-privilege service credentials, audited support access, session revocation and MFA for privileged users. Platform support receives time-limited, purpose-scoped access through a recorded process; there is no invisible impersonation feature.

Uploads, import files, public forms and external webhooks are untrusted. Apply file validation, parser limits, formula-injection handling in spreadsheet exports, sanitisation and resource limits. Do not log private document contents, tokens or salary data.

Audit records capture tenant, actor, delegated actor where relevant, action, resource, time, reason, correlation ID and safe change details. Protect audit integrity and restrict access. Retention and erasure policies need category-specific rules and legal review; do not promise every record can be deleted instantly.

Track database growth, slow tenant queries, failed reminders, payment exceptions, job backlog, permission errors, storage usage and backup health. Configure school-local schedules and platform UTC timestamps correctly.

Start with a single deployment region chosen for actual residency/support needs. Organisation region and school location are configuration dimensions, not permissions. Multi-region deployments require deliberate routing and transfer design later.

## 13. Acceptance scenario matrix

| Scenario | Required result |
|---|---|
| Teacher A requests another tenant's student ID | Denied; no existence or field disclosure |
| Tenant context absent in worker | Query fails closed |
| Connection reused after tenant request | New request cannot inherit previous context |
| Teacher teaches multiple subjects/sections | Access matches each active assignment |
| Teacher leaves during active session | Subsequent protected requests denied; history retained |
| Parent has children in two tenants | Contexts isolated; access only through verified links |
| Guardian access revoked | New reads/downloads denied; short-lived link exposure bounded |
| Results entered but unpublished | Parent cannot view results or generated draft report |
| Student repeats/skips/moves down | New approved placement; old results preserved |
| Student transfers within group | Enrolment changes; no duplicate capacity count or silent money movement |
| Cross-tenant transfer | Only selected approved package imported; no source browsing |
| Same webhook delivered repeatedly | One confirmed payment effect |
| Two payments allocate concurrently | Allocations cannot exceed approved limits |
| Refund provider fails | Refund remains failed/pending; no false success |
| Payment received before reminder execution | Reminder balance rechecked and suppressed/updated |
| Two stock orders compete for last book | No overselling without explicit backorder policy |
| Public photo permission withdrawn | Publication removed and caches invalidated; private history follows policy |
| Module disabled | Disallowed new work stops; history and approved financial/safety run-off follow the planning capability matrix |
| Import has invalid rows | Preview errors before commit; no hidden partial enrolment |
| Restore from backup | Records, tenant boundaries and file references verified |

Add unit tests for domain rules, integration tests for DB/queues/providers, permission matrix tests, end-to-end scenario tests and load tests for actual expected concurrency. These checks verify risks, not implementation details.

## 14. Implementation sequence and gates

### Phase 0 — specifications

Agree tenant/school/accounting boundaries, data dictionary, permission catalogue, module contracts, billing definitions and scenario matrix. Validate progression/finance/document policies with pilot schools. Record decisions in architecture decision records.

### Phase 1 — foundation

Identity, tenancy, scoped authorisation, entitlement engine, student/family records, dated enrolments, academic structure, staff assignments, audit, import/export and file controls. Gate: two-tenant isolation tests and guardian/teacher permissions pass.

### Phase 2 — first usable school operations

Fees/payments, attendance, assessment/progress, report publication and communication. Gate: partial payments, duplicate webhooks, progression, teacher departure and unpublished results tested against real pilot workflows.

### Phase 3 — digital presence and differentiated service

Admissions, parent service, re-enrolment, website and moderated media. Gate: lead-to-enrolment flow, parent resolution workflow and public/private publication isolation demonstrated.

### Phase 4 — additional operational modules

Procurement/books/inventory, library, transport, HR/payroll, boarding/meals and restricted health workflows according to paid demand. Each passes module activation/deactivation and dependency tests.

### Phase 5 — group expansion

Consolidated reporting, internal transfers, carefully controlled external transfer packages, enterprise SSO and more integrations. Design their contracts early; defer full implementation until needed.

## 15. Rules for keeping the project understandable

Maintain six canonical documents in the repository: data dictionary, module catalogue, permission catalogue, API contracts, event catalogue and scenario matrix. Update them with each change. Keep architecture decisions short and dated.

Every feature issue must state owner module, records touched, permission, scope, workflow states, notifications, commercial entitlement and acceptance scenarios. Reject issues described only as a screen.

Definition of done: validated migration; tenant-safe API; permission tests; state transition tests; audit evidence; usage/entitlement behaviour; failure recovery; updated contracts; pilot acceptance where relevant.

Do not: start with microservices, use a single unrestricted super-admin school role, share private tables with website code, overwrite class/history, treat payment redirects as truth, store all modules in generic JSON, build silent cross-tenant identity merges, or price usage without measurable meters.

## 16. Decisions still to make before development

1. Pilot geography and school types; supported boards and languages in release one.
2. Exact pricing bands, included media/messages, grace periods and onboarding scope.
3. Login methods, identity provider and future enterprise SSO requirements.
4. Accounting/payment ownership, merchant setup and reconciliation responsibilities.
5. Report card/progression policies and confidential-record access rules.
6. Media consent, retention/export policies and jurisdiction-specific review.
7. Initial team capacity, launch scope and support commitments.
8. Hosting/runtime selections, backup objectives and measured capacity assumptions.

The architecture decisions above can proceed now. These remaining choices should be validated before committing production policies or delivery dates.
