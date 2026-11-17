# School ERP User Journey Gaps

**Evidence basis:** [Current State Audit](CURRENT_STATE_AUDIT.md), current frontend/backend owners and routes, [manual runbook](../guides/71_Manual_Testing_and_User_Journeys.md), [school-admin manual journey](../guides/73_School_Admin_User_Journey_Manual.md), and the browser tests named below. This is a source-based usability and release-gap assessment, not live-school acceptance. No application tests or database operations were run for this document.

## Executive Assessment

A pre-provisioned school team can complete selected staff workflows: school structure setup, student/guardian collection, immediate enrolment, attendance, assessment review/publication, manual fee collection, receipts, reversals, and limited client-side reporting. These are separate, permission- and policy-dependent slices. The repository does not establish a single accepted fresh-organisation-to-parent journey.

The hardest blocks are not button polish: first-school authority and policy prerequisites are not demonstrated as a supported real-operator path; teacher assignments and timetables do not exist; family HTTP routes are deliberately closed; and enrolment has no promotion/transfer lifecycle. School-operations browser coverage is synthetic and does not prove a real school's provisioning, policy setup, PostgreSQL concurrency, or deployment readiness. Keep the existing guarded owners; do not solve these gaps by loosening school scope or enabling the portal flag without its owner prerequisites.

## Journey Findings

### 1. Platform administrator creates an organisation and enables schools

- **Can it be completed today?** Partially. A qualified platform operator can issue a separate school-administrator login and create an organisation through the reviewed onboarding flow. The independent owner must then sign in and create/activate schools; these steps are not one completed launch journey.
- **Navigation:** Sign in, complete strong/MFA verification, open `/platform/onboarding`; after independent review, the school owner signs in, selects the organisation, then opens **School setup -> Schools**.
- **Operations/data:** `POST /api/v1/platform/local-accounts`, `POST /api/v1/platform/organisations/onboard`, reviewed owner approval and membership establishment, then the school setup route `/api/v1/tenants/:tenantId/admin/schools` and school activation command `/api/v1/tenants/:tenantId/schools/:id/commands/activate`. Relevant owners include [onboarding.js](../../frontend/onboarding.js), [auth/http.mjs](../../backend/auth/http.mjs), and [setup/activation.mjs](../../backend/setup/activation.mjs).
- **Missing steps/integrations:** Real operator and independent-reviewer provisioning, ownership evidence, initial approved policies/capabilities, and an accepted fresh-school handoff remain out-of-band. Onboarding does not provide subscription administration or automatically configure a school.
- **RBAC/privacy:** Platform role plus recent strong/MFA assurance is required. The reviewer must independently approve the exact owner profile. The issued administrator account is not silently linked to an organisation before review.
- **UX friction:** There are multiple sign-ins and role handoffs. The blocked-state text uses identity/security language and can send an operator to account settings or an identity administrator without resolving missing reviewer provisioning.
- **Playwright:** [onboarding.test.mjs](../../tests/browser/onboarding.test.mjs) covers responsive reviewed organisation/admin-account creation and access loss; it ends with the owner seeing no schools. [activation.test.mjs](../../tests/browser/activation.test.mjs) covers school/year activation separately. Neither proves the combined first-school launch.
- **Smallest practical change:** Define and support the operator/reviewer provisioning and first-school handoff as one auditable release path, then add a disposable-PostgreSQL browser journey across both identities. Do not remove independent review or self-approve policy.

### 2. Organisation administrator configures multiple schools

- **Can it be completed today?** Yes for an organisation administrator with current organisation-scoped setup authority and the reviewed setup policies; not demonstrated as a fresh-organisation production journey.
- **Navigation:** **Overview -> select a school -> School setup -> Schools**; use the school cards to enter each school's workspace. The setup route is `/tenants/:tenantId/admin/schools/:schoolId`.
- **Operations/data:** Create and activate school records through `/api/v1/tenants/:tenantId/admin/schools` and the school activation command. Per-school campuses, academic years, terms, accounting entities, and campus/accounting assignments use their corresponding setup owner routes. Relevant UI and routing are in [workspace.js](../../frontend/workspace.js), [setup.js](../../frontend/setup.js), and [setup-meta.js](../../frontend/setup-meta.js).
- **Missing steps/integrations:** Multi-school configuration is composed from separate setup records; no organization-level bulk setup/import flow is evidenced. Policies and reference records must already be approved and in scope.
- **RBAC/privacy:** School-scoped authority should not be treated as organisation-wide authority. Each operation is reauthorized by the setup owner; organisation-wide configuration needs its specific binding and assurance.
- **UX friction:** Users must repeat setup per school. Some reference lists can be unavailable to a role, after which other flows expose a manual UUID field. The selected school context must remain obvious to avoid creating records under the wrong school.
- **Playwright:** [setup.test.mjs](../../tests/browser/setup.test.mjs), [calendar.test.mjs](../../tests/browser/calendar.test.mjs), and [activation.test.mjs](../../tests/browser/activation.test.mjs) cover individual setup/activation flows. [login.test.mjs](../../tests/browser/login.test.mjs) covers school scope, but there is no complete multi-school administrator setup journey.
- **Smallest practical change:** Add a desktop/phone scenario that configures two synthetic schools under one organization and proves scope isolation and persistence. Consider reusable organization-level defaults only after the repeated real-user setup burden is confirmed.

### 3. School administrator sets academic years, classes, sections, subjects, and staff

- **Can it be completed today?** Partially. Years, terms, programmes, grades, and sections can be configured. Subjects are not a setup catalogue, and staff access is managed on a separate route; there is no teacher-to-class/subject assignment.
- **Navigation:** **School setup -> Academic years / Terms / Programmes / Grades / Sections**; staff is **School tools -> Manage staff**. The setup routes are `/tenants/:tenantId/schools/:schoolId/academic-years`, `/terms`, `/programmes`, `/grades`, and `/sections`.
- **Operations/data:** Setup owners create/update the supported academic structure. Assessment creation later accepts a typed subject name. Staff account/role owners use `/staff-logins` and `/employee-access`; those do not create a teaching assignment. See [setup-meta.js](../../frontend/setup-meta.js), [school-operations.js](../../frontend/school-operations.js), and [employee-http.mjs](../../backend/access/employee-http.mjs).
- **Missing steps/integrations:** Subject catalogue, curriculum/subject-to-grade links, teaching assignments, periods, timetables, and substitute scheduling are absent from the released owner surface.
- **RBAC/privacy:** Academic setup is school-scoped and policy-gated. A school staff role is not proof of assignment to a class or subject; do not infer teaching authority from a role label.
- **UX friction:** Setup is split across modules. Subject names are free text in assessment forms, so spelling and naming can diverge. There is no single school-year setup checklist showing prerequisites and completion.
- **Playwright:** [setup.test.mjs](../../tests/browser/setup.test.mjs) and [calendar.test.mjs](../../tests/browser/calendar.test.mjs) cover supported structure. Staff tests cover role workflows, not subject or teaching assignments.
- **Smallest practical change:** Specify and implement the subject catalogue and teacher/section/subject assignment contract before adding UI. Then validate assignment conflicts and scope in the owner and browser tests.

### 4. School admits students, assigns guardians, and enrols them in classes

- **Can it be completed today?** Partially. Student and guardian records, pending guardian links, and immediate enrolment approval/application exist. A verified parent access journey does not.
- **Navigation:** **School setup -> Students -> Create student**; **Guardians -> Create guardian**; **School setup -> Guardian links / Enrolments**. School-specific routes include `/tenants/:tenantId/schools/:schoolId/students`, `/guardian-links`, and `/enrolments`; guardian collection is `/tenants/:tenantId/admin/guardians`.
- **Operations/data:** Student/guardian CRUD, guardian-link creation and evidence/review owners, then enrolment create -> approve -> apply. The owners are [registry/students.mjs](../../backend/registry/students.mjs), [registry/guardians.mjs](../../backend/registry/guardians.mjs), [registry/guardian-links.mjs](../../backend/registry/guardian-links.mjs), and [registry/enrolments.mjs](../../backend/registry/enrolments.mjs); records include students, guardians, guardian links, and enrolments.
- **Missing steps/integrations:** Contact verification, link verification, verified parent-account binding, purpose grant, and portal projection are separate gated prerequisites. A pending link does not give a family access. No clean, accepted registration-to-parent journey is present.
- **RBAC/privacy:** Student and guardian personal fields require personal-data permissions and applicable D11 policy. Guardian authority evidence is not an ordinary school form field. School users cannot self-bootstrap parent access; current source revocation and scope changes must clear private state.
- **UX friction:** The workflow spans separate screens and reviewer actions; unavailable reference lists may lead to manual UUID entry. Labels such as "pending" must not be mistaken for verified family access.
- **Playwright:** [students.test.mjs](../../tests/browser/students.test.mjs), [guardians.test.mjs](../../tests/browser/guardians.test.mjs), [guardian-links.test.mjs](../../tests/browser/guardian-links.test.mjs), and [enrolment-lifecycle.test.mjs](../../tests/browser/enrolment-lifecycle.test.mjs) cover separate synthetic journeys, not one end-to-end admission flow.
- **Smallest practical change:** Keep collection separate from verification. First provide a tested, user-visible workflow for progressing an authorized synthetic guardian link through the approved contact/account owners; only then include the portal in the integrated journey.

### 5. School administrator creates teacher accounts and assigns teaching responsibilities

- **Can it be completed today?** Partially. A school-issued login can be created and a school role granted separately. Teaching responsibilities (classes, subjects, periods) cannot be assigned.
- **Navigation:** **School tools -> Manage staff** opens **Staff management**; the page contains login and role-management controls. The direct role endpoint is `/api/v1/tenants/:tenantId/schools/:schoolId/employee-access`; login issuance/reset uses `/staff-logins`.
- **Operations/data:** Issue a local login, complete first-login password replacement, establish the eligible staff association/account binding, select/assign a school role, and later revoke the role. Tables/owners include local account issues, staff profiles/bindings, and role bindings. See [school-staff-logins.js](../../frontend/school-staff-logins.js), [employees.mjs](../../backend/access/employees.mjs), and [school-local-account-http.mjs](../../backend/access/school-local-account-http.mjs).
- **Missing steps/integrations:** Employment profile/lifecycle, teacher subject/class assignment, and timetable are absent. A newly issued login has no automatic school permission; invitation acceptance and role assignment are distinct.
- **RBAC/privacy:** Credential issuance and role grants require current authority and stronger verification. Roles are school-scoped and should remain least-privilege. Temporary passwords must be delivered privately and replaced by the user.
- **UX friction:** The staff hub previously exposed three labels for the same staff-management destination and claimed the separate access review could not yet be created in the workspace. This was corrected on 2026-10-31: one **Manage staff** destination remains, and login confirmation says school access must be granted separately after review. Teacher assignment and workforce lifecycle remain unavailable.
- **Playwright:** [school-staff-login.test.mjs](../../tests/browser/school-staff-login.test.mjs), [employee-access.test.mjs](../../tests/browser/employee-access.test.mjs), [employee-direct-role.test.mjs](../../tests/browser/employee-direct-role.test.mjs), and [employee-invitations.test.mjs](../../tests/browser/employee-invitations.test.mjs) cover distinct synthetic identity/role paths.
- **Smallest practical change:** Completed 2026-10-31: consolidated the navigation and corrected the confirmation copy while preserving separate login issuance and role assignment. Teaching responsibilities still require a dedicated assignment owner, not a role-label workaround.

### 6. Teacher signs in, sees assigned classes, records attendance, and enters results

- **Can it be completed today?** Not as a teacher-assignment journey. A staff account holding suitable school-wide attendance/assessment permissions can operate on sections, but the application does not establish that the staff member is assigned those sections.
- **Navigation:** **School tools -> Open school operations -> Attendance / Assessments and results**. **Schedule and workload** is another operations tab, not a personal teacher timetable.
- **Operations/data:** Attendance and assessment owners list/create/view section records and record actions through the Phase 1 endpoints; shared authorization checks validate tenant, school scope, capability, policy, and action. The checks in [phase1/kernel.mjs](../../backend/phase1/kernel.mjs) are school-scoped; no teacher-to-section assignment check was found in the attendance/assessment owners.
- **Missing steps/integrations:** Teacher assignment, assigned-class landing, period/timetable, cover assignment, and teacher-specific authorization are absent. The schedule view composes attendance sessions and assessments rather than assigned teaching slots.
- **RBAC/privacy:** Current school-level scope is useful for school operators but is broader than a teacher's assigned classes. Before introducing teacher UI, enforce assignment scope in the owning API, not only by hiding other classes in the browser.
- **UX friction:** A teacher can see a generic operations surface, and a tab called "Schedule and workload" may imply a personal timetable it does not provide. Reference lookup may fall back to manually entered identifiers.
- **Playwright:** [school-operations.test.mjs](../../tests/browser/school-operations.test.mjs) uses synthetic attendance/academic roles and exercises operations; it does not prove assigned-class visibility or assignment enforcement.
- **Smallest practical change:** Define a teacher-to-section/subject assignment owner and enforce it on attendance/assessment reads and writes. Add a negative cross-section authorization case before exposing a teacher-specific landing view.

### 7. School creates exams, enters marks or grades, reviews, and publishes results

- **Can it be completed today?** Yes for a basic staff workflow, with pre-provisioned permissions and policy. This is not a configured grading/GPA system, and parents cannot currently see the published result.
- **Navigation:** **School tools -> Open school operations -> Assessments and results**; create assessment, open it, enter marks or Grade/GPA, then have a different authorized reviewer review and publish. Corrections are made from the assessment detail.
- **Operations/data:** Assessment create, result entry, review, publish, and correction commands use the assessment owner and persist assessment/result/correction history. The UI accepts a typed subject, exam period/title, date, and maximum mark. See [academics/assessments.mjs](../../backend/academics/assessments.mjs) and [school-operations.js](../../frontend/school-operations.js).
- **Missing steps/integrations:** No configured grading scale, calculated GPA/term average, progression decision, or released parent projection. Grade labels are recorded values, not proof of a GPA calculation model.
- **RBAC/privacy:** School-scoped permissions apply; review requires a different user from the latest result author. Published data remains unavailable to parents while the portal route is closed.
- **UX friction:** Free-text subjects permit inconsistent spelling. Mark/grade support is present, but the UI does not guide administrators through an institution's grading scheme.
- **Playwright:** [school-operations.test.mjs](../../tests/browser/school-operations.test.mjs) covers grade-only entry, independent review/publication, correction, and responsive navigation in a synthetic fixture.
- **Smallest practical change:** Preserve the working mark/grade review path. Specify the grading scale and GPA semantics with school owners before implementing calculations; extend integration acceptance to the authorized school database after isolated tests.

### 8. Parent signs in and sees only their children's information

- **Can it be completed today?** No. Family access is deliberately unreleased in current source.
- **Navigation:** A parent can sign in, but **Family** is not added to workspace navigation. Direct portal calls under `/api/v1/tenants/:tenantId/portal/{children,attendance,results,child-overview}` return 404.
- **Operations/data:** The UI gate is `familyProjectionReleased=false` in [workspace.js](../../frontend/workspace.js); [portal/http.mjs](../../backend/portal/http.mjs) denies each current portal route. Portal service/component code is not an available API. Required owner chain includes verified guardian/contact, child link, account binding, current purpose grant, payer/entitlement, and safe child projection.
- **Missing steps/integrations:** The independent purpose, payer, and projection owners have not been released together. Historical preview claims are not current-source evidence.
- **RBAC/privacy:** This must remain closed until every child is projected from current, verified authority and revocation immediately removes access. Never infer parent rights from a student/guardian record or a pending link.
- **UX friction:** A parent has no productive next step in the application today; asking a school admin to "review access" cannot complete the missing owner chain.
- **Playwright:** [family-overview.test.mjs](../../tests/browser/family-overview.test.mjs) asserts hidden navigation and 404 denials. [family-portal.test.mjs](../../tests/browser/family-portal.test.mjs) covers a component/service fixture, not the released HTTP route.
- **Smallest practical change:** No safe one-line enablement exists. Complete and review the contact, identity, purpose, payer, and projection owners, then add positive and revocation tests proving a parent sees only currently linked children.

### 9. School records fees, receives payments, issues receipts, and reviews dues

- **Can it be completed today?** Yes for a basic manual ledger with current finance authority, active student/placement, and approved policy. It is not online payment processing or full accounting.
- **Navigation:** **School tools -> Open school operations -> Fees and dues** to create a fee item/map charges; **Payments and receipts** to filter students, open a statement, record payment, print receipt, and review/reverse a payment.
- **Operations/data:** Fee item/assignment, student charge, statement, payment/receipt, and reversal owners are exposed through Phase 1 finance routes. See [finance/fees.mjs](../../backend/finance/fees.mjs) and [school-operations.js](../../frontend/school-operations.js).
- **Missing steps/integrations:** No gateway intent/confirmation, settlement, refund, chargeback, or reconciliation. Bus/books fee categories do not provide transport or library workflows.
- **RBAC/privacy:** Finance permissions are separate from academic/attendance access; writes are scoped and audited, and reversal requires appropriate authority/reason. Student statements and receipt data are private.
- **UX friction:** Reference selectors can degrade to UUID entry when lists are unavailable. Some roles may see report actions whose underlying attendance/assessment endpoints they cannot read; authorization still belongs to the API, but the denied action is a dead end.
- **Playwright:** [school-operations.test.mjs](../../tests/browser/school-operations.test.mjs) covers fee item/mapping, payment, receipt, independent reversal, and retry behavior in a synthetic fixture.
- **Smallest practical change:** Keep manual collection as the supported path. Gate optional report actions by current read permissions and improve reference availability before considering a payment provider.

### 10. Administrator generates class-level reports and printable student records

- **Can it be completed today?** Partially. The client can produce class-filtered roster/dues CSV, student attendance/progress reports, bulk print queues, class packet summaries, and printable statements/receipts. There is no dedicated governed reporting owner or scheduled report workflow.
- **Navigation:** **School tools -> Open school operations -> Payments and receipts -> Filter students by class -> select a student / build a packet / Generate all outputs**.
- **Operations/data:** The client composes current student/enrolment/charge, attendance-session, and assessment reads from their existing owners; it has no separate report API. See [school-operations.js](../../frontend/school-operations.js), [academics/attendance.mjs](../../backend/academics/attendance.mjs), [academics/assessments.mjs](../../backend/academics/assessments.mjs), and [finance/fees.mjs](../../backend/finance/fees.mjs).
- **Missing steps/integrations:** Latest print/CSV/packet additions have no recorded browser assertions. No centralized report definitions, scheduled jobs, export audit/download controls, or demonstrated large-school performance. The roster displays up to 300 matches; packet generation makes repeated detail reads, so volume and latency need evidence.
- **RBAC/privacy:** Source owner APIs still authorize each read, but the client combines personal, attendance, result, and finance data. Report actions should be limited to staff with all required read scopes, and exported files need school-approved handling.
- **UX friction:** Reporting is located under Payments and receipts, even when the task is academic or attendance reporting. Some report actions can be shown to finance-only users and then fail on the source read. The page mixes outputs, statement search, and payment actions.
- **Playwright:** [school-operations.test.mjs](../../tests/browser/school-operations.test.mjs) covers the original attendance/results/fees/payment flow; it does not assert the latest class report, print queue, packet, or CSV controls.
- **Smallest practical change:** Add focused desktop/phone browser assertions for each report output and a role-negative case; then gate each action by its source read permissions and measure a representative synthetic school size.

### 11. Student is promoted, fails/repeats, changes section, or transfers schools

- **Can it be completed today?** Partially. A registrar can create, independently approve, immediately apply, and end an enrolment. Promotion, repeat/fail decisions, future scheduling, and inter-school transfer are not complete workflows.
- **Navigation:** **School setup -> Enrolments -> create/view enrolment -> Approve / Apply / End**. The detail route is `/tenants/:tenantId/schools/:schoolId/enrolments/:id`.
- **Operations/data:** The enrolment owner supports `approve`, `apply`, and `end` commands on enrolment records, with current source, version, policy, audit, and independent-draft-review checks. See [registry/enrolments.mjs](../../backend/registry/enrolments.mjs) and [enrolment-lifecycle.js](../../frontend/enrolment-lifecycle.js).
- **Missing steps/integrations:** No promotion/repeat decision, future-effective transition, rollover, transfer package, receiving-school acceptance, or coordinated source/destination lifecycle. Changing section by ending and recreating an enrolment is not equivalent to a reviewed transfer.
- **RBAC/privacy:** D10 placement policy and current school scope apply. Transfer must avoid exposing the student's record to the destination before valid authority and must preserve an auditable history.
- **UX friction:** The current form makes the immediate-only boundary explicit, but schools need a multi-step academic-year transition that the current actions cannot represent. Future-dated placement attempts are rejected rather than queued.
- **Playwright:** [enrolment-lifecycle.test.mjs](../../tests/browser/enrolment-lifecycle.test.mjs) covers independent approval, immediate apply/end, retry, and access-loss clearing; it does not cover promotion, repeat, or transfer.
- **Smallest practical change:** Agree on promotion/repeat/section-change semantics and source/destination ownership first; add explicit versioned lifecycle commands and a transfer review path rather than encoding them as generic edits.

### 12. Teacher leaves, changes subjects, or is temporarily replaced

- **Can it be completed today?** No for workforce lifecycle or substitution. An administrator can revoke a school role; that does not record leave, reassign teaching, or terminate the staff association.
- **Navigation:** **School tools -> Manage staff** for role management. No leave, subject-change, substitute, or teaching-history route exists. The schedule tab is not a substitute-management screen.
- **Operations/data:** Employee access owners grant/revoke role bindings and support limited invitation/association flows. No released workforce leave, assignment, cover, or teaching-history owner was found. See [employees.mjs](../../backend/access/employees.mjs) and [workspace.js](../../frontend/workspace.js).
- **Missing steps/integrations:** Employment dates/status, leave approval, subject/class assignment change, substitute selection/conflict check, effective dates, and historical cover audit are absent.
- **RBAC/privacy:** Role revocation should remove permissions but must not be represented as employment termination. A substitute must receive only the approved classes and dates; avoid broad permanent role grants as a workaround.
- **UX friction:** Staff access is visible, but users have no obvious route to handle an absent teacher or preserve who taught a class on a given day.
- **Playwright:** [employee-access.test.mjs](../../tests/browser/employee-access.test.mjs) and [employee-invitations.test.mjs](../../tests/browser/employee-invitations.test.mjs) cover synthetic access/association changes only. No leave/substitute test exists.
- **Smallest practical change:** Deliver in dependency order: teaching assignments, dated substitute command with conflict checks, then teaching-history projection. Add revocation and cross-school negative tests; do not treat a role grant as cover assignment.

## Ranked Actions

### P0: Prevents core usage

1. **Complete the trusted first-school launch path and acceptance evidence.** The current platform onboarding test, school activation test, setup tests, and business-operation tests are disconnected; production/operator provisioning, reviewed policies, and a single fresh-school journey are not accepted. Do not bypass the reviewer or auto-grant capability.
   - **Impacted files:** [frontend/onboarding.js](../../frontend/onboarding.js), [frontend/app.js](../../frontend/app.js), [backend/access/onboarding.mjs](../../backend/access/onboarding.mjs), [backend/setup/activation.mjs](../../backend/setup/activation.mjs), [tests/browser/onboarding.test.mjs](../../tests/browser/onboarding.test.mjs), [tests/browser/activation.test.mjs](../../tests/browser/activation.test.mjs), [tests/browser/manual-school-journey.test.mjs](../../tests/browser/manual-school-journey.test.mjs).
   - **Dependencies:** Named platform operator/reviewer provisioning, school-owner handoff, approved initial policy/capability procedure, disposable PostgreSQL environment.
   - **Complexity:** High; partly operational governance, partly integration validation.
   - **Test approach:** Add one disposable-PostgreSQL browser journey across independent operator, reviewer, owner, and school administrator identities; assert no implicit memberships/roles and preserve denials on missing approval.

2. **Keep the parent journey release-blocked until its complete proof and projection chain is released.** Parent access is in the requested core journey but the current workspace and API intentionally deny it.
   - **Impacted files:** [frontend/workspace.js](../../frontend/workspace.js), [frontend/family-portal.js](../../frontend/family-portal.js), [backend/portal/http.mjs](../../backend/portal/http.mjs), [backend/portal/service.mjs](../../backend/portal/service.mjs), guardian/contact/account/purpose owners under [backend/registry](../../backend/registry), [tests/browser/family-overview.test.mjs](../../tests/browser/family-overview.test.mjs), [tests/browser/family-portal.test.mjs](../../tests/browser/family-portal.test.mjs).
   - **Dependencies:** Independently reviewed contact verification, guardian-link authority, account binding, purpose/payer owners, safe child projection, revocation invalidation, and explicit release approval.
   - **Complexity:** High; privacy-sensitive cross-owner workflow.
   - **Test approach:** Positive and negative real-HTTP browser scenarios for one and multiple linked children, unrelated child denial, purpose expiry/revocation, source changes, logout, and access loss. Keep the current 404/hidden behavior until those pass.

### P1: Important operational gaps

3. **Implement and enforce teacher-to-section/subject assignments before advertising teacher workflows.** This closes journeys 3, 5, 6, and part of 12; current school-wide roles are not teacher assignments.
   - **Impacted files:** [frontend/setup.js](../../frontend/setup.js), [frontend/school-operations.js](../../frontend/school-operations.js), [frontend/workspace.js](../../frontend/workspace.js), [backend/academics/attendance.mjs](../../backend/academics/attendance.mjs), [backend/academics/assessments.mjs](../../backend/academics/assessments.mjs), [backend/phase1/kernel.mjs](../../backend/phase1/kernel.mjs), [backend/access/employees.mjs](../../backend/access/employees.mjs).
   - **Dependencies:** Subject catalogue, assignment owner/data model, term/date semantics, approved timetable scope, migration and capability definitions.
   - **Complexity:** High; authorization must be enforced in every owning read/write path.
   - **Test approach:** Owner tests for assignment lifecycle/conflicts plus HTTP/browser tests proving teachers see and mutate only assigned sections; retain a school administrator workflow and explicit cross-section denial.

4. **Add explicit student progression and transfer lifecycle.** Replace the assumption that ending and recreating an enrolment is an acceptable promotion/repeat/transfer.
   - **Impacted files:** [backend/registry/enrolments.mjs](../../backend/registry/enrolments.mjs), [frontend/enrolment-lifecycle.js](../../frontend/enrolment-lifecycle.js), [frontend/setup.js](../../frontend/setup.js), [tests/browser/enrolment-lifecycle.test.mjs](../../tests/browser/enrolment-lifecycle.test.mjs).
   - **Dependencies:** School-year rollover rules, promotion/repeat decisions, future-effective state model, source/destination authority, audit/history and fee/attendance/guardian consumer behavior.
   - **Complexity:** High; cross-school transfer is a multi-owner workflow.
   - **Test approach:** Add command and browser scenarios for promote, repeat, section change, future effective date, transfer acceptance, overlap prevention, source revocation, and unauthorized destination access.

5. **Accept core workflows on a disposable PostgreSQL environment.** Existing isolated browser fixtures establish useful behavior but not PostgreSQL concurrency, actual operator policy setup, or a full end-to-end school.
   - **Impacted files:** [tests/browser/manual-school-journey.test.mjs](../../tests/browser/manual-school-journey.test.mjs), [tests/browser/school-operations.test.mjs](../../tests/browser/school-operations.test.mjs), [tests/database-startup-postgres.test.mjs](../../tests/database-startup-postgres.test.mjs), [runtime-validation-report.md](runtime-validation-report.md).
   - **Dependencies:** Explicitly disposable/rollback-only PostgreSQL target, current migrations, synthetic identities, distinct scoped roles, current policy/profile setup.
   - **Complexity:** Medium-high; test/environment work, not permission to use a shared or production database.
   - **Test approach:** Extend the gated PostgreSQL acceptance path to school setup through student, staff, attendance, assessment, fees, payment, and reversals; include multi-connection idempotency/version cases and record exact environment and skip/pass evidence.

### P2: UX improvements

6. **Make staff navigation and login handoff unambiguous.** Remove duplicate labels for one URL and align the credential success message with the separate role-management workflow.
   - **Impacted files:** [frontend/workspace.js](../../frontend/workspace.js), [frontend/school-staff-logins.js](../../frontend/school-staff-logins.js), [tests/browser/school-staff-login.test.mjs](../../tests/browser/school-staff-login.test.mjs), [tests/browser/employee-access.test.mjs](../../tests/browser/employee-access.test.mjs).
   - **Dependencies:** Preserve separate credential issuance, staff association, and role assignment; no backend change required.
   - **Complexity:** Low.
   - **Test approach:** Assert one clearly named staff-management destination, a truthful next step after login creation, and that creating a login still grants no permission.

7. **Remove avoidable reference-ID dead ends and permission-mismatched report actions.** Prefer authorized selectors or explain the missing permission/prerequisite instead of presenting a raw UUID field; only show reports the current user can read.
   - **Impacted files:** [frontend/school-operations.js](../../frontend/school-operations.js), [frontend/setup.js](../../frontend/setup.js), [tests/browser/school-operations.test.mjs](../../tests/browser/school-operations.test.mjs), [tests/browser/setup.test.mjs](../../tests/browser/setup.test.mjs).
   - **Dependencies:** Keep API authorization authoritative; confirm intended minimum permissions for each reference and report.
   - **Complexity:** Medium.
   - **Test approach:** Exercise roles with and without reference/report permissions; assert safe empty/denied states, no confusing manual-ID invitation, and no report action that predictably returns 403.

8. **Add browser acceptance for class reports and exports, including volume behavior.** The features exist in source but are not covered by the current operations browser journey.
   - **Impacted files:** [frontend/school-operations.js](../../frontend/school-operations.js), [tests/browser/school-operations.test.mjs](../../tests/browser/school-operations.test.mjs).
   - **Dependencies:** Authorized synthetic attendance, result, enrolment, and charge records; agreed CSV/print contents and an approved test size.
   - **Complexity:** Medium.
   - **Test approach:** Verify class filter, dates, selection, queue, packet, attendance/progress/dues outputs, CSV contents, print-friendly layout, role denial, phone overflow, and bounded read counts at representative scale.

### P3: Future enhancements

9. **Add online payment integration only after manual finance workflows and PostgreSQL acceptance are stable.** A payment provider is not selected and should not be assumed.
   - **Impacted files:** Future finance owner and payment UI, [backend/finance/fees.mjs](../../backend/finance/fees.mjs), [frontend/school-operations.js](../../frontend/school-operations.js), payment owner tests.
   - **Dependencies:** Provider choice, signed confirmation/webhook contract, idempotency, settlement/reconciliation, refund and dispute policy.
   - **Complexity:** High.
   - **Test approach:** Provider sandbox plus forged/replayed webhook denial, duplicate settlement, refund/reversal, reconciliation, and PostgreSQL concurrency tests.

10. **Defer broad modules and governed reporting until the requested operational journeys work end to end.** Library, transport, payroll, admissions, general documents, scheduled reporting, and commercial lifecycle are not substitutes for the missing school/teacher/parent owners.
   - **Impacted files:** Future module-specific owners and contracts; avoid expanding current setup/operations routes prematurely.
   - **Dependencies:** Product priority, data ownership, policy and privacy review, supported service integrations.
   - **Complexity:** High and module-dependent.
   - **Test approach:** Require a source-owner/API/RBAC/UI journey and release acceptance for each selected module; do not count schema/contracts or catalogue entries as completion.

## Evidence Limits

- Existing Playwright coverage uses synthetic identities and isolated fixtures. It does not constitute real-school, production, or configured-PostgreSQL acceptance.
- No application tests were run when this assessment was prepared. Follow-up focused smoke evidence is recorded in [PLAYWRIGHT_SMOKE_REPORT.md](PLAYWRIGHT_SMOKE_REPORT.md): two isolated fixture browser tests passed, but configured PostgreSQL acceptance, deployment, credentials, and live-school configuration remain unverified.
- Current source takes precedence over older notes: the Family UI/API is closed today even where historical preview notes describe an available parent session.
