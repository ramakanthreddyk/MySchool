# 09 — End-state records, relationships and invariants

Logical planning catalogue, not database migrations. All tenant-owned references must preserve tenant integrity; school/entity constraints are additional, not substitutes. Fields below define the key relational structure; final release-specific dictionaries add complete types, validations and indexes.

## Ownership graph

```mermaid
flowchart TD
  U[Global login user] --> M[Tenant membership]
  O[Organisation / tenant] --> M
  O --> S[Schools]
  S --> C[Campuses]
  O --> E[Accounting entities]
  C --> CA[Dated campus / entity assignment]
  E --> CA
  S --> Y[Academic years and terms]
  Y --> SEC[Sections / programmes]
  ST[Student] --> EN[Dated enrolment]
  SEC --> EN
  GP[Guardian party] --> GL[Verified child relationship and access grant]
  ST --> GL
  M --> GL
  SP[Staff profile] --> EP[Employment period]
  EP --> TA[Dated teaching assignment]
  SEC --> TA
  M --> RB[Scoped role binding]
```

Guardian/student/staff profiles may exist without login. A login links to a tenant party through a verified binding; changing email does not change party identity. A person may be staff and guardian, but their granted contexts and confidential data remain distinct. Do not equate legal entity, tenant, school and campus IDs.

Here, **party** means a logical person/organisation role, not a mandate to put all profiles in a universal person table. Students, guardians and staff retain owner-specific profiles; user bindings and payer references use validated typed links with real referential constraints. Fee payer accounts may represent an authorised external sponsor without creating a guardian. Define the permitted party subtypes and their binding constraints in the field-level dictionary.

### Cardinality and independence rules

- Organisation → schools, school → campuses, school → academic years, year → terms/sections: one-to-many. A section has exactly one valid year/grade/programme/campus context; compound constraints prevent mismatched references.
- Campus ↔ accounting entity: many-to-many across dated assignments where expressly supported; each charge chooses exactly one entity. A default assignment for the same charge category/date must be unambiguous.
- Global user ↔ organisation: many-to-many through at most one current membership record per user/tenant; dated status history is separate. Profile bindings are explicit and verified, not inferred from role names.
- Student ↔ guardian: many-to-many with child-specific relationship, authority and access-grant records. Family membership, financial responsibility, medical consent and pickup rights are separately dated.
- Student → enrolments: one-to-many across time and approved programmes; a placement references one selected section context. Subject/group participation is many-to-many through dated enrolments/assignments, not a single current subject column.
- Staff → employment periods/teaching assignments: one-to-many; assignments may span classes through validated group members. No role binding is automatically permanent because an employment record exists.
- Membership ↔ roles/scopes: many-to-many via qualifying dated typed bindings; role ↔ permissions is many-to-many. Approval decisions reference the exact actor binding and workflow content version.
- Charge ↔ payment: many-to-many through allocations. Payment → refunds: one-to-many with summed limits. Settlement ↔ transaction: explicit settlement lines permit partial/multiple settlement evidence without duplicating received money.
- Asset ↔ depicted subjects/consents: many-to-many; publication → immutable approved asset version. Website pages reference permitted public versions only.
- Module ↔ plan version: many-to-many via capabilities; subscription item → one accepted price/plan version and explicit scope; entitlement grants have bounded effective dates.

## Foundation and participation catalogue

| Record group | Principal relationships | Required invariant / history |
|---|---|---|
| organisations, schools, campuses | School belongs to tenant; campus to school | Reorganising ownership is a reviewed migration, not editable tenant_id |
| accounting_entities, campus_accounting_assignments | Entity tenant-local; dated campus mapping | No ambiguous overlapping default assignment; past charges retain their entity |
| users, external_identities, sessions | Global issuer/subject → user; session → user/auth context | Verified linking; user disable differs from one membership ending |
| tenant_memberships, party_user_bindings | Membership → global user/tenant; binding → local party | Same user may have many memberships; profile data stays tenant-local |
| invitations, ownership_recovery_cases | Intended membership/scope and verified evidence | Single-use/expiry/revocation; no automatic domain takeover |
| academic_years, terms, programmes, grades | School-local calendar and versioned progression identity | Explicit date/overlap and calendar rules; no universal numeric grade |
| sections, capacity_reservations | Year/grade/programme/campus targets | Scope consistency; expiry; competing reservations and enrolments counted atomically |
| students, student_aliases, duplicate_cases | Tenant-local permanent identity | Stable history; merge review; external ID remapping versioned |
| families, guardians, guardian_links | Family grouping; explicit guardian/student relation | Grouping grants no access; disputed/ended links preserve evidence |
| guardian_access_grants, payer_obligations | Grant → child/guardian/bound membership; responsibility → payer/charge | Guardian, emergency contact, pickup authority and debtor are independent relationships |
| enrolments, enrolment_amendments | Student → programme/year/section with effective dates | Approved parallel programmes only; corrections preserve recorded/effective times |
| staff_profiles, employment_periods | Tenant staff party; dated employer/school participation | User identity not deleted on departure; visiting contractors explicit |
| teaching_assignments, delegation_grants | Staff/membership → target subject/class/task; dated | Valid active participation; no scope expansion; substitution expiry |
| roles, permissions, role_permissions, role_bindings | Membership → role → typed scoped resource | Effective dates, grant ceiling, review and revocation; no arbitrary scope strings |
| approval_policies, approval_steps, decisions | Workflow/request/version → bounded independent actor | Approval tied to reviewed content version; material edit invalidates approval |
| audit_records, policy_versions | Actor/delegate/action/resource/context/version | Integrity-protected, safe diffs; secrets and confidential bodies excluded |

## School-domain catalogue

| Owner / records | Relationships | Invariant / lifecycle |
|---|---|---|
| Academics: curriculum_versions, curriculum_subjects, subject_enrolments, teaching_groups, timetable_versions, timetable_slots | Curriculum → grade/subject; student/assignment → teaching group | Approved version; no teacher/room/group overlap without explicit rule; elective eligibility |
| Attendance: sessions, roster_snapshots, entries, amendments, followup_cases | Dated session → enrolment snapshot; entry → student | Unknown differs from absent; one valid current entry; amendments not overwrite |
| Assessment: schemes, definitions, components, attempts, marks, moderation, publications, progression_decisions | Scheme/version → eligible students/attempts; publication → immutable values | Missing/exempt/absent distinct; validated weights/rounding; result and placement separate |
| Progress support: objectives, observations, evidence_links, support_plans, reviews, parent_summaries | Student/plan → dated author/evidence; summary → selected approved content | Internal and family-visible content distinct; reviewed expiry/closure |
| Admissions: enquiries, applications, evidence, evaluations, offers, acceptances | Prospect/application → chosen school/year; offer → reservation | Prospect is not student enrolment; handoff uses stable source command |
| Fees: schedule_versions, charges, adjustments, concessions, agreements, disputes | Charge → liable party/student/source/entity/currency; adjustment → charge | Immutable posted amount; dated allocations/adjustments reconstruct balance |
| Payments: intents, transactions, allocations, receipts, refund_cases, settlements, exceptions | Merchant/provider transaction → money; allocation → charge; refund → original money | Funds/limits locked; source deduplication; gross/net/fees distinguished |
| Communication: drafts, approved_notices, audience_snapshots, jobs, deliveries, acknowledgements | Notice/version → selected eligible recipient/channel | Current authority rechecked; no implicit read acknowledgement |
| Parent service: cases, participants, assignments, responses, commitments, meetings, intentions | Verified child context; assigned staff; dated family statements | Field visibility and escalation owner; withdrawal intent is not enrolment end |
| Learning: resource_versions, assignments, eligibility_snapshots, submissions, feedback | Teaching group → assignment; student → attempts | Published version/withdrawal evidence; submission completeness explicit |
| Media: assets, scan_results, derivatives, albums, consents, visibility_grants, public_versions | Private asset → subjects/authority/purpose; approved derivative → public projection | Consent coverage current; originals/thumbnails obey access; revocation tracked |
| Documents: template_versions, issuance_requests, issued_documents, revisions, tokens | Approved source snapshot → issuance/version/reference | Number/reference uniqueness; issued payload immutable; supersession chain |
| Website: domain_records, page_versions, approvals, public_profile_projections, deployments | Tenant/school-owned domain; approved content references | Ownership verified; no private-table reads; revoked assets excluded from rollback |

## Later operational and platform catalogue

| Owner / records | Relationships | Invariant / lifecycle |
|---|---|---|
| Procurement: suppliers, requisitions, orders, order_lines, goods_receipts, invoice_matches | Entity/supplier → approved order; receipt → line | Partial quantity/price differences explicit; approved supplier bank changes controlled |
| Inventory: items, locations, lots/serials where needed, movements, reservations, orders, fulfilments, returns, counts | Source receipt → stock movement; reservation → order/customer | Exact units, movement ledger; damage/expiry/quarantine; reconciled counts |
| Library: titles, editions, copies, holds, loans, renewals, fine_requests | Physical copy → student/staff borrower | One active possession; reviewed loss/return; fine source unique |
| Transport: vehicles, route_versions, stops, capacity, assignments, trips, manifests, trip_events, incidents | Dated service → student; trip → vehicle/driver/roster | Vehicle/driver availability; safe handover; location retention and freshness |
| Boarding: rooms/beds, allocations, rollcalls, leave_requests, departure/return_events | Bed/time interval → student; leave → guardian/authorised approver | No overlapping bed use; current resident safety persists during debt review |
| Meals: menus, dietary_rules, meal_plans, dated_orders, fulfilments, cancellations | Student/service/date → menu and approved safety instructions | Capacity/cutoff; allergens updated through authorised health contract |
| Health: verified_instructions, incidents, care_actions, restricted_notes, acknowledgements | Student → source authority/reviewer; incident → operational follow-up | Restricted note separation; emergency access and correction audited |
| Workforce extended: contracts, leave_balances, leave_requests, asset_returns | Employment → effective pay/leave; approvals → role authority | No silent historical policy recalculation |
| Payroll: pay_terms, inputs, runs, salary_lines, approvals, disbursement_handoffs, adjustments | Entity/period/employment → approved pay snapshot | Sensitive field permissions; gross/net/liability reconciliation |
| Accounting: accounts, mapping_versions, journals, journal_lines, periods, reconciliations | Entity/currency/source → balanced journal | Unique source effect; controlled period close/reopen; correction entries |
| Reporting: metric_versions, projections, projection_checkpoints, report_jobs | Owner-approved data → metric/version/as-of | Provenance, scope and freshness retained |
| Integration: connections, mappings, cursors, sync_runs, quarantines, transfer_manifests | Scoped connector → owner/external ID; selected transfer package → destination | One field authority; recipient verification; replay/import idempotency |
| Commercial: contract/plan/usage/invoice/capability records | Document 08 relationships | Platform billing separate from school money |
| Platform: object_metadata, outbox, inbox, job_runs, checkpoints, dead_letters | Tenant/resource → approved service principal/job | No unscoped worker access; bounded retries; replay does not repeat external effects |

## Cross-cutting modelling requirements

1. **Time:** separate effective date, recorded timestamp, approval timestamp and publication timestamp. Pin school timezone for school-day operations and contract timezone for commercial periods. Test leap day, daylight-saving transitions and future/backdated actions.
2. **Deletion:** master records referenced by postings, documents or history cannot be hard-deleted casually. End/archive, redact or anonymise according to category policy and holds. Actor evidence uses a retained identifier even if personal details are removed.
3. **Versioning:** mutable workflow versions, approved configuration versions and published snapshots have distinct purposes. Changing one does not retroactively change the others.
4. **References:** external IDs include source connection and scope; human identifiers include their school/year/entity series. Neither email nor mobile is a permanent unique person identifier.
5. **Money:** exact precision, currency exponent/rounding policy and minimum units; no cross-currency allocation without a separately specified FX workflow. FX and inter-entity clearing are outside R1 and explicit end-state decisions.
6. **Units/capacity:** stock conversions, partial fulfilment, reservation expiry and shared capacity pools need exact rules. Attendance count and billable enrolment count are different metrics.
7. **Custom fields:** typed, versioned, permission-aware definitions with validation/search/export/retention classification; changing type requires reviewed migration.
8. **Proof:** restriction, approval, source and consent decisions reference evidence, policy version and responsible actor without copying sensitive evidence into broad events.

## Reorganisation and end-state changes

Closing a campus ends new placements and creates relocation, staff, asset and financial tasks. Splitting/merging schools or tenants requires a reviewed export/import migration, ownership verification, identity/guardian rebinding, entity settlement decisions and reconciliation. Never update tenant_id across arbitrary rows.

Changing accounting entity or currency affects future eligible operations only unless an approved migration explicitly handles open items. Issued receipts and previous postings retain original entity/currency. A school leaving a group loses group-scoped grants immediately while its legal data ownership/export arrangements are reviewed.

Final per-module specification must enumerate every field and relationship before that module is built. This logical catalogue plans the final architecture without claiming complete executable DDL.
