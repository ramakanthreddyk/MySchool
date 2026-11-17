# Phase 1 — Essential School ERP

> Historical first milestone within the active all-24-group target. For current whole-application status and dependency order, see [document 62](../archive/reviews/62_Full_Application_Review_and_Completion_Plan.md). Older counts and pending-test notes below are dated evidence, not current status.

Status: active delivery plan, implementation in progress, based on the user's Phase 1 workflow, 23 October
2026; scope defaults confirmed by the user on 23 October 2026. This plan
replaces the all-catalogue/Phase 2 scope as the active delivery target. The
293-table/1,162-operation catalogue remains a future reference, not a Phase 1
backlog or completion denominator.

## Product outcome

A school administrator can set up one school, invite employees and grant
school-scoped roles, register students and place them into academic classes,
record academic progress, configure tuition and optional service fees, and
track payments. A verified parent can sign in and see only their own linked
child's current academic status and fee/payment history.

Phase 1 is a responsive web application developed and tested in code. It does
not include live database/server provisioning or frontend deployment; those
remain final-stage work. Isolated local database fixtures are permitted for
development tests and do not count as environment setup.

## Implementation progress — 23 October 2026

Phase 1 code-complete slice (verification pending): by user direction, all
remaining Phase 1 code was written before running automated tests. Forward
migration 0043 (0001-0042 untouched) adds assessments/results/corrections, fee
items, fee assignments (whole year, grade, section or one student), student
charges, receipt sequences, payments/allocations, attendance submit/correct
helpers and `app.portal_child_overview`. New owners
`backend/academics/attendance.mjs` (generate register from placed students,
mark, submit, reasoned correction), `backend/academics/assessments.mjs`
(create, enter results, independent review, publish, reasoned correction) and
`backend/finance/fees.mjs` (fee items for tuition/bus/books/sports/uniform/
activity/exam/other, preview and map to students, charge generation/cancel,
statements, manual payments with allocations, receipt numbers and independent
reversal) are mounted by `backend/phase1/http.mjs`. Parents get
`GET portal/child-overview` (placement, attendance summary under the
attendance purpose, published results only, open charges and payments). The
contract module `planning/contracts/school-erp-phase1-contracts.cjs` adds 34
operations with RBAC eligibility (teacher, attendance_admin, academic_head,
finance_admin, cashier, reconciler); generated client/types are refreshed.
Staff UI `frontend/school-operations.js` (attendance, assessments, fees and
dues, payments and printable receipts) mounts per school from scoped
permission keys; `frontend/family-portal.js` adds "View progress and fees".
Not yet run: node tests, browser desktop/phone journeys, OpenAPI checks for
this slice. T010-T020 stay unchecked until that evidence exists. Known limits:
no unallocated credit/advance payments, no online payment provider, generic
attendance create/edit/lock/cancel remain catalogued but unreleased, and real
first-school/provider/guardian-proof bootstrap needs final-stage infrastructure.

Latest enrolment continuation: REQ-004 now has restricted signed-HTTP draft
creation, independent latest-author approval, immediate active apply and dated
end, with native responsive typed lifecycle controls. Repaired forbidden
status INSERT, full-row encoding into a closed id/version receipt, missing
released command capabilities, nonexistent UI personal clearance and blocked
restricted-parent label reads. Forward migration 0042 adds a draft default and
narrow source-lock/transition helpers; runtime still cannot directly update
status and all 0001-0041 source is untouched. Current actual placement sources,
same-binding MFA action/view, hard denials, live capabilities, independent scoped
D10 policy, immutable owner-audit provenance, date/overlap/capacity and exact
version/status replay govern changes. End effective_on is the first excluded
day; scheduling, empty intervals, extending a previous end and unsupported
transfer/correction stay gated rather than pretending a worker applied them.

Final unchanged-source/specification evidence: 124/124 automated tests, four
actual signed HTTP/isolated SQL desktop+360px Chrome scenarios, OpenAPI and
implementation/delivery contract checks pass. All 34 planning cases pass on a
standalone rerun after the chained mutation runner hit its existing VM timeout.
All 276 sealed source/task-specification hashes stayed unchanged. Counts:
80 installed declarations, 42 migration source files, 99 counted operations;
catalogue 294/1,170 remains roadmap context. T008/T009/T022 remain partial:
active academic parents/student and independent review are fixture prerequisites,
not clean school/registration acceptance; future execution, transfer/correction
and real PostgreSQL multi-connection concurrency remain unproven/unreleased.
See [enrolment evidence](../brain/phase1-enrolment-lifecycle/batch-report.yaml).
Full school/first-time employee setup, actual student/guardian proof,
attendance/results, finance and parent journeys remain unfinished.

Latest invitation continuation: reviewed exact-existing-active-linked-member
invite/list/own-list/accept/pending-revoke and responsive manager/employee
consumers are implemented. Independent employee MFA acceptance creates a staff
profile and exact account association, invalidates membership access/version,
and commits audit/events/closed receipt; it grants no role. A separate reviewed
administrator command assigns the suggested school role. New forward migration
0041 preserves 0001-0040 and installs two existing canonical staff tables plus
one new private invitation table. Immutable source, exact versions, current
original issuer/policy/role and duplicate/expiry guards protect the flow.

Final unchanged-source/specification results: 118/118 automated tests; three
signed HTTP/isolated SQL browser scenarios, each desktop and 360px phone;
OpenAPI, implementation contracts, delivery DAG and 34 planning cases pass.
Canonical guardian-purpose policy dependency/consumer-map omissions described
in earlier evidence below are repaired. An initial mutation timeout under
competing test load passed standalone and in the final sequential run.
T004-T006 remain partial: no first-time provider identity/account membership
bootstrap, verified employment/full staff lifecycle, multi-school staff reuse
or real-server concurrency proof. Manager invitation history is bounded to
100, not paginated; expired pending requests require explicit revoke before
reissue. An already-accepted same-key confirmation may outlive invitation
expiry only with the actual current staff binding and current issuer/policy/role.
See [invitation evidence](../brain/phase1-employee-invitations/batch-report.yaml).
The full school/student/academic/finance/parent acceptance journeys remain
unfinished; Phase 1 is not complete. No live setup/deployment or broad task
acceptance is implied.

Earlier role-only evidence:

Latest continuation implements only the existing-linked-member school-role
portion of REQ-002: reviewed bounded context/assign/revoke commands, generated
typed client and responsive inline staff-access controls. An independently
approved D04 policy lists exact members and school-only role-content hashes;
current MFA action+view in one owner/security binding and all hard denials
protect every command and retry. Changes immediately invalidate member access
and commit with audit/event/closed receipt. New helper migration 0040 adds no
table and preserves 0001–0039; runtime has no direct RBAC write privilege.

Final automated suite: 113/113. Six focused employee/audit tests, OpenAPI and
implementation-contract checks, and one desktop/360px-phone browser scenario
pass. Browser evidence uses actual signed fixture login/HTTP/isolated SQL,
committed-response loss/stable retry, grant/revoke and current-manager
revocation/private clearing. Full employee invitations, identity linking and
staff records remain missing; T005/T006 are partial, not checked off. Real-server
concurrency remains unproven. Broader delivery-plan validation reports existing
guardian-purpose policy-binding dependencies and consumer-mapping gaps. See
[role sub-slice evidence](../brain/phase1-employee-access/batch-report.yaml).

Earlier admin evidence: T003 is in progress. The signed-login assurance blocker and reviewed operator
onboarding consumer are implemented and tested: 109/109 automated tests,
OpenAPI/implementation contract checks, and a desktop/360px-phone Chrome
scenario pass. The browser scenario exercises actual HTTP/isolated SQL,
committed-response loss/stable retry, independent owner login and current
operator revocation/private-state clearing. Provider/operator/ownership-review
prerequisites are isolated synthetic fixtures, not production approvals.

Full school activation/bootstrap, employee identity/invitation and complete RBAC management,
attendance acceptance, results, fees/payments and parent academic/financial
views remain unfinished. T003 is not checked off and Phase 1 is not complete.
See [the admin batch evidence](../brain/phase1-admin/batch-report.yaml). That earlier
admin sub-slice added no migration. Neither sub-slice configured or deployed a
live environment.

## Requirements

- **REQ-001 — School setup:** A legitimate first school owner/admin can establish
  the school and minimum academic configuration without self-assigning
  platform-wide authority.
- **REQ-002 — Employee access:** An authorized admin can invite employees,
  assign a small set of least-privilege school roles, change/revoke access, and
  verify that each employee's actions are limited to their current school,
  assigned role and permitted records.
- **REQ-003 — Student register:** Authorized employees can create and maintain
  student records and the guardian/contact information required for safe school
  operations.
- **REQ-004 — Academic placement:** A student can be placed in an academic year,
  programme/grade, section and applicable subjects through a dated enrolment.
- **REQ-005 — Academic status:** Staff can record attendance and publish a
  minimal assessment/result summary. Parents see current placement, attendance
  and published results only; draft or unpublished results remain private.
- **REQ-006 — Fee catalogue and mapping:** Authorized finance staff can define
  tuition and optional charge categories (for example bus, books, sports or
  other school services), set amounts and due periods, and map eligible fees to
  a student, academic cohort or explicitly selected service. Optional fee
  categories do not imply a full transport, library/inventory or sports
  operations module.
- **REQ-007 — Payments:** Authorized staff can record payments, allocate them to
  charges and show due, partial, paid and outstanding states with a receipt and
  correction trail. Financial movements must not be reduced to a mutable
  balance field.
- **REQ-008 — Parent access:** A parent account is connected only through the
  verified guardian-to-student relationship and current school authorization.
  The parent can view permitted children, academic status and fee/payment
  information, but cannot gain staff rights or see another family's data.
- **REQ-009 — Safe responsive operation:** Staff and parent workflows work on
  desktop and phone; access loss, logout, school/context changes and stale
  updates clear private UI state and prevent subsequent reads/writes.
- **REQ-010 — Development-stage boundary:** Implement features, schema and
  isolated tests only. Do not provision/configure a real database or server,
  apply migrations to a deployed database, or deploy the frontend in Phase 1.

## Current-state analysis and gaps

The current inventory reports 80 of 294 declared tables and 99 of 1,170
catalogue operations as present/implemented. These are catalogue signals, not
acceptance evidence; some listed operations and installed declarations are
partial, unreleased or lack an end-to-end journey.

The older pilot review and `pilot-scope.json` classify 282 tables and propose
89 candidates; they are not aligned with the current 293-table overlay, and
their shortlist is explicitly not approved or deployable. Do not use that
shortlist as Phase 1's physical schema.

| Workflow area | Existing evidence | Phase 1 gap |
|---|---|---|
| School setup | Basic school, campus, accounting metadata and academic year/term/programme/grade/section setup owners and responsive setup consumers exist. | Verify the actual owner-bootstrap path, simplify to one-school essentials, and prove a clean admin setup journey with no self-escalation. |
| Identity and RBAC | Scoped school-role context/grant/revoke and reviewed exact-existing-account employee invitation/acceptance now have typed responsive consumers, owner negatives and independent desktop/phone evidence. | First-time provider identity/account membership bootstrap, employment lifecycle and full school-to-employee acceptance/concurrency remain unfinished; prelinked-account fixtures are not that evidence. |
| Student register | Student, guardian and guardian-link owner paths and typed consumers exist. | Verify the journey against actual guardian/contact proof and the active access contract; keep field masking and school scope through edits and context changes. |
| Academic placement | Restricted signed HTTP draft/create, independent approve, immediate apply and dated end now pass current source/policy/version/capacity/overlap checks; native desktop/phone controls pass independent-account retry/clearance tests. | Prove clean school/student setup rather than fixture-active parents; future scheduling, transfer/correction and real-server concurrency remain unproven/unreleased. No broad placement task is complete. |
| Attendance and progress | Attendance tables and command code exist. | The current audit counts no attendance operation as implemented. Wire and verify generate/mark/submit/correct. Add the minimum assessment entry, review and published-result projection required for the promised parent academic status. |
| Fees and payments | No fee or payment tables/operations are currently inventoried as implemented. | Build a narrow school-fee ledger, optional fee-to-feature/student mapping, payment allocation, receipts, corrections and staff workflows. Avoid the full commercial SaaS billing, accounting or provider ecosystem. |
| Parent login and portal | Guardian invitations, binding, revocation, purpose controls and a child-list projection exist. | Prior-proof-to-account integration is not fully proven. The portal has no academic or fee/payment projection. Complete the real authorization chain before exposing either projection. |
| Bus/books/sports | No transport or library operations are inventoried as implemented. | Phase 1 supports these as optional fee/service categories only. Route/vehicle/dispatch, book inventory/loans and sports scheduling/teams remain separate later scope unless explicitly promoted. |
| Delivery evidence | Automated tests exist for the current codebase; synthetic fixtures cover some prerequisites. | No complete admin-to-parent school journey is proven. Require actual isolated HTTP/database owner flows and desktop/phone browser evidence; fixtures alone do not satisfy release acceptance. |

The full catalogue grew because it models 24 feature groups (including payroll,
accounting, procurement, inventory, admissions, transport, boarding, health,
enterprise integration and SaaS subscription billing) and often lists separate
list/view/create/edit APIs for each resource. Phase 1 must select complete
user-visible vertical workflows instead. Do not keep 293 or 1,162 as a Phase 1
target, and do not replace them with an arbitrary new table/API cap. Add a
record or operation only when a Phase 1 workflow, integrity invariant or privacy
boundary requires it.

## Confirmed decisions and scope boundaries

1. **Payment provider:** Provider selection remains deferred. The user
   confirmed Phase 1 supports staff-recorded cash/bank/manual payments and
   parent-visible payment status/history. Online checkout and provider
   settlement are not release requirements until a provider is selected.
2. **Academic status:** The user confirmed the first parent view includes
   current academic year, programme/grade/section and enrolment state,
   attendance summary, and published subject/assessment results. No
   learning-management system, timetable engine, analytics or support-case
   records.
3. **Optional services:** The user confirmed bus, books, sports and similar
   items are feeable offerings/categories in this phase. Operational
   fulfillment modules are deferred and must not be implied by showing a fee
   line.
4. **Commercial platform billing:** School subscription billing, entitlements
   and nonpayment restrictions are outside this school ERP Phase 1.
5. **School scope:** Start with a single school context. Preserve tenant/school
   isolation in the design and tests; multi-school group workflows are later
   scope.

The confirmed choices define this plan; revise the scope only if the user
changes one of these decisions.

## Dependency-ordered implementation plan

### Step 1 — Freeze Phase 1 scope and acceptance

- **1.1** Map each requirement to a named owner, actual consumer and acceptance
  journey. Reclassify all-catalogue work as deferred/context-only for this
  release.
- **1.2** Audit existing student, enrolment, attendance, guardian account,
  fee/payment and portal contracts for gaps before generating new schema or
  routes. Preserve all published migrations and use forward-only changes when
  a selected feature requires them.

### Step 2 — Complete school bootstrap and employee RBAC (REQ-001, REQ-002)

- **2.1** Close the initial school-admin handoff and verify its authority
  boundary.
- **2.2** Implement employee invitation and account binding.
- **2.3** Expose a small role assignment/revocation experience for school
  administrator, registrar/teacher and finance staff. Enforce least privilege,
  current membership, school scope, role-assignment authority and revocation at
  the backend, not only in the UI. Do not introduce generic permission CRUD or
  self-service super-admin grants.

### Step 3 — Finish student registration and academic placement (REQ-003, REQ-004)

- **3.1** Harden the existing student/guardian forms and scoped APIs, and
  verify actual contact/link prerequisites and personal-field masking.
- **3.2** Complete dated enrolment lifecycle and eligible section placement.
- **3.3** Verify capacity, academic-year dates, stale versions, duplicate/retry
  behavior and correction boundaries. Keep students, guardians and employees
  as distinct identities.

### Step 4 — Deliver attendance and minimum academic results (REQ-005)

- **4.1** Wire attendance owner commands and responsive staff views.
- **4.2** Add only the assessment/result records and staff actions required to
  enter, review and publish a basic result.
- **4.3** Keep unpublished content staff-only and make parent publication a
  deliberate state transition with a clear correction history.

### Step 5 — Deliver school fees, optional fee mapping and payment tracking (REQ-006, REQ-007)

- **5.1** Define tuition and school-service fee items, effective periods and
  eligible students/cohorts.
- **5.2** Implement charge generation and due dates, including duplicate
  prevention.
- **5.3** Implement payment allocation, partial payment, receipts and reviewed
  reversals/corrections.
- **5.4** Provide a staff finance workflow and a clear statement of current
  charges and payment state.
- **5.5** Verify fee/payment invariants and keep transport routing, stock
  control, sports administration and school subscription billing outside this
  phase unless separately approved.

### Step 6 — Complete verified parent access and read-only family views (REQ-008, REQ-009)

- **6.1** Prove the real invitation/claim, identity binding and
  guardian/student authorization path.
- **6.2** Expose only the child's current placement, attendance, published
  results, charges and payment history in a typed, bounded portal.
- **6.3** Build responsive parent consumers and test multiple children,
  multiple guardians, siblings, revocation, access loss, school changes,
  logout and cross-family denial.
- **6.4** Add owner-level isolation and publication tests before enabling the
  projections.

### Step 7 — Source-sealed Phase 1 validation (REQ-001–REQ-010)

- **7.1** After all implementation is frozen, run migrations and owner commands
  only against isolated development/test databases, plus focused and regression
  automated tests and API/contract checks.
- **7.2** Run desktop/phone browser journeys against unchanged source/task
  specifications and capture migration hashes and observed test evidence.
- **7.3** Resolve failures before declaring Phase 1 complete. Production
  database/server setup and frontend deployment remain a separate final-stage
  plan.

## Executable task breakdown

- [x] T001 [Plan:1.1] Record this Phase 1 boundary in `PROJECT_BRAIN.md`, `planning/brain/HANDOFF.md`, `scripts/audit-feature-gaps.mjs` and `planning/README.md`; label the 24-module catalogue as future reference.
- [x] T002 [Plan:1.2] Map existing setup, access, registry, enrolment, attendance, assessment, fee, payment and portal contracts to REQ-001–REQ-010 in this plan; record gaps without marking generated declarations complete.
- [ ] T003 [Plan:2.1] Trace the authorized first-school-admin bootstrap in `backend/access/onboarding.mjs`, `backend/setup/activation.mjs` and `backend/setup/http.mjs`; add focused tests for valid bootstrap, replay, unauthorized self-escalation and wrong-school context.
- [ ] T004 [Plan:2.2] Add `backend/access/employees.mjs`, its HTTP owner boundary and canonical employee invitation/account-binding contract under `planning/contracts/`; reject duplicate, expired, cross-school and revoked invitations.
- [ ] T005 [Plan:2.3] Add `frontend/employees.js` using `frontend/api-client.js`, `frontend/api-routes.js` and `frontend/api-types.d.ts` for minimal employee and role assignment/revocation; clear private state on access loss, context changes and logout.
- [ ] T006 [Plan:2.3] Test least-privilege employee roles, role-grant authority, cross-school access denial, immediate revocation, idempotent retry and concurrent stale-version conflicts in focused `tests/` cases.
- [ ] T007 [Plan:3.1] Review and complete student/guardian field projections and actual contact/link prerequisites in `backend/registry/students.mjs`, `backend/registry/guardians.mjs` and related tests; preserve personal-field masking and sibling isolation.
- [ ] T008 [Plan:3.2] Complete enrolment lifecycle and section eligibility in `backend/registry/enrolments.mjs` and the generated typed route/client; cover active-year dates, capacity, overlap, stale versions, retry and correction denial.
- [ ] T009 [Plan:3.3] Validate responsive student, guardian and enrolment forms in `frontend/setup.js` and related components for keyboard access, visible focus, accessible errors and mobile layouts.
- [ ] T010 [Plan:4.1] Wire the attendance API and staff consumer to `backend/registry/attendance.mjs`; implement explicit scoped authorization and version/retry guards for generate, mark, submit and correction.
- [ ] T011 [Plan:4.2] Add minimal assessment entry/review/publication owner and typed staff UI under `backend/`, `frontend/` and `planning/contracts/`; make unpublished results inaccessible to parent identities.
- [ ] T012 [Plan:4.3] Add attendance and assessment tests for enrolled-student scope, reviewer/teacher role, publication state, correction history, revocation, duplicate requests and cross-school denial.
- [ ] T013 [Plan:5.1] Define the narrow Phase 1 fee item, student/cohort/service assignment and charge lifecycle in canonical contracts before adding forward-only migration source; exclude commercial subscriptions and full optional-service operations.
- [ ] T014 [Plan:5.2] Implement fee schedule and charge owners for tuition plus optional categories such as bus/books/sports, with effective dates, assignment preview and duplicate-charge prevention.
- [ ] T015 [Plan:5.3] Implement payment recording/allocation, partial payment, receipt and reviewed reversal/correction with transactional history/audit and stable retry; initially support staff-entered/manual payment methods.
- [ ] T016 [Plan:5.4] Add finance staff screens and typed API client for fee setup, student charges, payment entry and balance/receipt views; ensure totals derive from authoritative charge/allocation movements.
- [ ] T017 [Plan:5.5] Test amount/currency validation, duplicate allocation, overpayment policy, concurrent payments, stale charge versions, reversal, receipt privacy and unauthorized fee edits; verify optional fee categories do not expose deferred service operations.
- [ ] T018 [Plan:6.1] Complete the actual guardian invitation-to-claim/account-binding proof journey before enabling parent financial or academic data.
- [ ] T019 [Plan:6.2] Add parent projections for current enrolment, attendance, published results, charges and payment history in `backend/portal/service.mjs` and `backend/portal/http.mjs`, with closed DTOs and server-authoritative child scope.
- [ ] T020 [Plan:6.3] Add responsive read-only family views in `frontend/family-portal.js`; verify child switching, phone/desktop, accessibility, logout, revocation and non-diagnostic access loss.
- [ ] T021 [Plan:6.4] Add parent isolation tests for unrelated students, sibling relationships, multiple guardians, revoked links/purpose, unpublished results and financial data.
- [ ] T022 [Plan:7.1] Run focused and full automated tests plus contract/OpenAPI checks on unchanged sources; record exact results, limitations and preserved migration hashes in the handoff.
- [ ] T023 [Plan:7.2] Run complete staff-to-parent journeys against isolated test services on desktop and phone; do not provision a live database/server or deploy the frontend.
- [ ] T024 [Plan:7.3] Update Phase 1 gap counts and mark only evidenced owner/consumer tasks complete; leave deferred catalogue items out of Phase 1 completion percentages.

## Acceptance journeys

1. **School admin and employee:** establish school → invite employee → employee accepts → assign least-privilege role → employee performs only permitted school action → revoke role and prove access is denied.
2. **Student to attendance/result:** registrar creates student and guardian → places student in active class/year → teacher marks and submits attendance → authorized staff enter and publish result → parent sees only published state.
3. **Fee assignment and collection:** finance creates tuition and optional service fee → assigns it to eligible students/cohort → charge is generated once → records partial and final payment → receipt and outstanding amount reconcile.
4. **Parent isolation and revocation:** verified parent claims account → sees linked child academics/fees → cannot access an unrelated student → guardian/link or purpose is revoked → next request and visible private state are denied/cleared.
5. **Responsive and lifecycle:** repeat key actions at desktop and phone widths; test stale versions, repeated requests, context switch, logout and denied actions without private diagnostic leakage.

## Requirement mapping

| Requirement | Plan items | Implementation evidence |
|---|---|---|
| REQ-001 School setup | 1.1, 2.1, 7.1 | `backend/access/onboarding.mjs`, `backend/setup/activation.mjs`, `backend/setup/http.mjs`, setup journey tests |
| REQ-002 Employee access and RBAC | 2.2–2.3 | employee invitation/role owner, generated contracts, responsive employee screen, scoped access tests |
| REQ-003 Student register | 3.1, 3.3 | `backend/registry/students.mjs`, `backend/registry/guardians.mjs`, student/guardian UI and privacy tests |
| REQ-004 Academic placement | 3.2–3.3 | `backend/registry/enrolments.mjs`, academic setup owners, enrolment lifecycle tests |
| REQ-005 Attendance and academic status | 4.1–4.3, 6.2 | `backend/registry/attendance.mjs`, assessment owner/UI, publication and parent projection tests |
| REQ-006 Fee catalogue and mapping | 5.1–5.2 | canonical fee contracts, forward migration source, fee schedule/assignment owner and tests |
| REQ-007 Payment recording and receipts | 5.3–5.4 | payment/allocation owner, receipt projection, finance UI and reconciliation tests |
| REQ-008 Parent login and child scope | 6.1–6.3 | guardian claim/binding owner, purpose/source checks, `backend/portal/service.mjs`, parent isolation tests |
| REQ-009 Safe responsive operation | 2.2, 3.3, 5.4, 6.3–6.4, 7.2 | typed clients, accessible responsive consumers, session/access-loss and browser evidence |
| REQ-010 Development-stage boundary | 1.1, 7.1–7.3 | project brain/handoff/dashboard, isolated-test evidence and explicit absence of deployment work |

## Out of scope for Phase 1

Full transport dispatch/routes/vehicle tracking; library inventory and loans;
sports team/tournament management; procurement and stock; payroll and general
ledger; school subscription billing; admissions and public website; messaging
delivery engine; learning management; group/enterprise operations; mobile
clients; provider selection and live payment integration; production database,
server and frontend deployment.
