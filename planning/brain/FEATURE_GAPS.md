# School ERP implementation inventory

<!-- BEGIN CATALOGUE FRESHNESS -->
This is the single current location for full-catalogue progress. The generated
snapshot below reflects the source at the most recent successful audit; dated
notes elsewhere are historical checkpoints. Counts do not establish feature
completion or release acceptance. See [STATUS](../../STATUS.md) for current verification limits and next work.
<!-- END CATALOGUE FRESHNESS -->

## Current priority gaps

- Students profile UX (2026-11-05): identity-first header, Overview-first section
  navigation, collapsed record timestamps and existing-student save/back flow
  implemented without backend or contract changes. Shared report filters survive
  section changes. Syntax checked only; desktop/phone layout, keyboard access,
  scoped denials and save/back page restoration await explicitly requested
  validation. This is not a student-domain completion or release checkpoint.
- Student profile achievements and print (2026-11-05): the academic report adds
  an Achievements panel (results and subject averages at or above 90%) and a
  print-only PDF path via the browser's Print / Save as PDF. Staff fee statements
  remain on the profile's Fees tab. A parent-login view of achievements, reports
  and payments is NOT built: the guardian portal exposes only children, attendance
  and results, and a fee view needs a new `portal.fees` permission, a forward
  migration and owner review. Syntax checked only; no browser or automated tests run.

- Admin/staff live workflow matrix (2026-10-31): the current shared browser
  session is portal-only (attendance/children/results) and cannot validate
  school-administrator or staff workflows. The prior live access snapshot
  identified `e2e.staff` as operations-enabled and `e2e.admin` as lacking
  phase-1 list permissions, but these were not freshly rechecked. Next blocker:
  use an already-authenticated `e2e.staff` session and freshly verify access
  context; do not reset credentials.
- Class-first roster regression (2026-10-31): isolated coverage now passes with
  realistic synthetic records. The prior option-missing failure came from
  fixture permissions assigned to ineligible roles and missing same-binding
  view/personal grants, not production filtering. Pagination coverage now
  matches the 300-row increments. An earlier full operations run had a
  separate later failure at result correction; it was not rerun after the final
  fixture edits. Previously observed repeated `academic-years` 403 noise
  remains to be rechecked under current staff access.

- Real browser Railway validation (2026-10-31): environment unblock is now
  complete (migration head 0066 + temporary credential recovery for
  `e2e.admin`/`e2e.staff`/`e2e.parent`) and live browser sessions are running
  on `5195`. Current first real blocker is guardian projection/routing:
  authenticated `e2e.parent` is landing in staff-oriented school workspace
  affordances instead of a family portal path, with downstream operation calls
  returning `403/404`. Staff workspace rendering also shows intermittent
  shell-only/non-interactive states after org selection. Continue from these
  live blockers before claiming role-complete functional coverage.

- Connected setup journey (2026-10-31): the previously blocked path after first
  school creation is now unblocked in isolated connected browser evidence.
  Same owner can create academic year, programme, grade and section with
  persisted, school-scoped records; unauthorized reviewer cannot perform these
  operations. Remaining chain for this objective is the next requested steps
  after section creation (employee login/role, student+enrolment, attendance,
  assessments publish, fees/receipt) in the same connected flow.

- Connected real-journey progression (2026-10-31): first blocker is fixed for
  platform onboarding through school creation in isolated connected fixtures.
  Verified sequence now reaches owner `School setup` and creates a school after
  profile/plan assignment. Next blocker is unresolved: academic-structure setup
  modules (for example `Academic years`) do not appear in owner navigation in
  this onboarding path because projected access-context still excludes academic
  permissions/capabilities despite seeded isolated grants. Continue from this
  blocker before attempting employee/student/attendance/assessment/fees chain.

- Platform organisation school-plan limits (2026-10-31): first V1 slice is now
  implemented with platform assignment and setup-count enforcement evidence.
  Focused isolated acceptance passed for API and browser journeys: assign
  school limit `2`, allow school A/B, reject school C, and preserve unaffected
  second-organisation entitlement behavior. Broader commercial plan lifecycle,
  billing workflows, and configured shared-database end-to-end evidence remain
  outside this completed slice.

- Class-exam and parent results usability (2026-10-30): assessment result entry
  now supports mark **or** grade/GPA, exam creation includes period/title
  helper, and parent published-results rendering handles grade-only rows cleanly.
  Forward migration `0065_assessment_grade_only_results.sql` is applied on the
  configured test DB; focused browser coverage passed:
  login/onboarding + school-operations + family-portal (4/4, exit 0). Remaining
  gap is full configured test-db multi-user manual pass across admin/teacher/
  parent accounts on shared preview data.
- School-operations messaging clarity (2026-10-30): fixed a confusing browser
  path where `404` in operations could show an access-loss message. `403`
  continues to clear private data as access-loss; `404` now reports not-found /
  action mismatch guidance. Focused browser operations journey passed 1/1
  (exit 0). Remaining gap stays configured test-db multi-user manual evidence.
- Sign-in retry ergonomics (2026-10-30): fixed a live browser issue where failed
  local sign-in cleared password but lost field focus. Password refocus now
  occurs after control re-enable, enabling immediate keyboard retry. Focused
  browser test (`tests/browser/local-login.test.mjs`) passed 1/1 (exit 0).
- Workspace simplicity follow-up (2026-10-30): platform onboarding is now
  hidden from regular school workspace views for platform operators with active
  memberships, while remaining available on `/platform/onboarding`,
  `/select-tenant`, or no-membership states. Focused browser coverage for login
  and onboarding passed (2/2, exit 0). Remaining gap is configured test-db
  manual multi-user page-by-page evidence.
- Browser journey stabilization (2026-10-30): the previously failing browser
  slice for access-profile, activation, login and onboarding was aligned to
  current workspace/setup behavior and rerun with family-overview; 5/5 passed
  (exit 0). A full browser rerun now also passed (`tests/browser/*.test.mjs`:
  21 passed, 0 failed, 1 skipped, exit 0). Remaining gap is configured
  test-db manual multi-user evidence in the shared preview.
- Configured test-db access path (2026-10-30): active local usernames were
  recovered via trusted owner read-only inspection, and `e2e.admin` was reset
  through the existing trusted local-provisioning path to restore authenticated
  preview testing on 5196. Browser sign-in + temporary-password replacement +
  tenant selection now have configured-db evidence. Role-binding test data was
  aligned so `e2e.admin` can reach school actions. Deeper school-operation
  authenticated journeys and PostgreSQL concurrency evidence remain outstanding.
- Sign-in journey follow-up (2026-10-30): username/password form now trims
  username input and reduces mobile typing friction (no autocorrect/caps/spell-
  check), with password field re-focus after failed sign-in. The focused local
  browser journey passed 1/1 with padded usernames, preserving current secret-
  clearing and MFA boundaries. Configured-database authenticated E2E remains
  blocked without valid current test credentials.
- Password-only school access (2026-10-30): ordinary work is available to
  basic sessions only through an explicit school-scoped role; organization-
  wide, platform, staff-security, and sensitive guardian/account workflows
  retain step-up. Focused PGlite/API and desktop/phone browser checks passed.
  Forward migration 0064 is now applied to the configured PostgreSQL test
  database via normal startup; the history is 64/64 and 9 active users remain.
  The DB-backed preview is healthy on port 5196, and the migrated enrolment
  owner is registered with its active-organisation guard. The user could not
  sign in, so authenticated configured-account end-to-end evidence and
  PostgreSQL business-operation/concurrency checks remain outstanding.
- Authentication UX follow-up (2026-10-30): Account settings now offers a
  retry when the authenticator-status request fails. The focused isolated
  browser journey passed at desktop and phone sizes, including transient 503
  recovery and the unchanged MFA-protected setup path. No configured account
  or database changed. The single global throttle lock remains a performance
  concern; replacing it safely needs a concurrency-tested rate-limit design.
- `npm run preview:manual` now uses the configured test database and existing
  local accounts rather than creating a parallel PGlite identity. A read-only
  inventory found 9 active users and 2 active organisations; runtime access
  correctly denies direct reads from `app.local_credentials`, so sign-in must
  use the backend's local-auth functions. Startup creates/resets no users or
  passwords. The existing test login entries resolve through the approved
  authentication function. Startup applied forward migration 0063; user count
  remains 9. Port 5195 now shows the database-backed login page, but password
  authentication was not attempted because the existing password is user-held.
- The 30 October school-admin browser walkthrough on isolated preview 5195
  created a pending reviewed invitation alongside the previously recorded
  synthetic school, campus, accounting entity, student and direct-assigned
  local staff login. The reviewed invitation is not accepted in that preview:
  the prepared account's user-controlled MFA code is unavailable. A separate
  focused PGlite browser test covers invite, accept, separate role grant,
  retries and persistence at desktop and phone widths. The preview's synthetic
  `core` profile limits its menus; source already includes academic setup,
  enrolment, guardian management and Phase 1 school operations behind access
  gates. Their presence in source is not acceptance of an integrated real-school
  workflow.
- Fixed Chrome's invalid-pattern error in the reviewed staff-reference field
  and clarified that school-issued logins use the direct-role path, not the
  policy-pinned invitation path. The focused browser test asserts reference
  validity and no pattern-regex console error.
- Fixed workspace setup-navigation availability for listable enrolment,
  accounting-entity, campus-accounting-assignment and other setup modules.
  School-operation reference reads now distinguish expected 403/404 access
  denial from service failures; stale responses no longer render manual-ID
  fallback forms, and manually entered IDs use canonical UUID syntax. Focused
  setup, guardian and school-operations browser journeys passed at desktop and
  phone sizes.
- Family portal and combined child overview remain intentionally gated until
  independent purpose, payer and projection owners are reviewed. F17 Library
  is 0/6 operations and F18 Transport is 0/10; `books` and `bus` are fee
  categories, not inventory or transport-route workflows.
- Staff management now exposes separate school-scoped paths: an administrator
  can save existing eligible non-admin roles and directly assign/revoke a
  selected role for a completed local login issued by that school; the old
  reviewed-policy path remains available for its exact approved members.
  Selection alone grants no access. Focused integration tests pass 12/12 and
  direct, reviewed-role and invitation browser groups pass 3/3 at desktop and
  phone widths. Migration 0063 was pending at that earlier checkpoint; it and
  0064 have since been applied to the configured test database (see the first
  bullet above).
  The School tools page now contains day-to-day operations only; staff login,
  role, direct-role and invitation controls are available on the separate
  Staff management route after an explicit navigation action. The focused
  desktop/phone role journey verifies this route boundary.
  Role removal does not lock a login; a general staff directory, account lock,
  external account onboarding and full multi-school staff lifecycle remain gaps.
- Latest isolated verification (30 October): actual frontend/backend HTTP and
  rendered Chrome flows use synthetic PGlite fixtures. They prove school-role
  selection, direct assignment, same-key retry, persistence, direct-path
  revocation and legacy reviewed-flow compatibility; they do not prove
  configured-database sign-in or multi-connection PostgreSQL concurrency.
  The existing manual school journey now builds its fixture directly from the
  shared test helpers; the duplicate isolated-preview launcher was removed.
  That focused journey passed 1/1. No real account, role or school record was
  created.
- Contract/client generation and OpenAPI parsing pass. The feature-gap audit
  reports 101/316 installed table declarations and 142/1,215 counted
  operations; catalogue counts are not feature acceptance.
- Latest fix-and-retest pass (30 October): three PostgreSQL groups and three
  browser groups passed. [The review report](evidence/end-to-end-review/REPORT.md)
  records exact coverage. The preview's prepared staff account completes
  invitation, acceptance, separate assignment, student access and revocation;
  arbitrary newly issued accounts remain outside that exact synthetic review.
- At that checkpoint, migrations 0059–0062 had been applied after a rollback-
  only preflight and the configured PostgreSQL database had 62 source
  migrations (later advanced through 0064, as noted above). The actual
  backend/frontend started and a seeded school account passed login, identity, membership,
  context and school-list checks. No real staff role or reviewer approval was
  created; complete deployment and protected business flows remain unaccepted.
- API/parser and implementation/delivery validation now pass, including 34
  planning cases, after correcting the profile consumer and audit guard and
  preserving task review metadata. These checks do not accept a feature.

- Focused enrolment and operations browser checks passed on 29 October in
  separate synthetic fixtures. Enrolment covered desktop/phone; operations
  covered desktop transactions and phone navigation/overflow. They do not yet
  form an integrated manual-preview school or establish real reviewed policy.

- Disposable manual preview now includes Registry school, a synthetic student,
  registry access, staff-login issuance and one prepared exact staff review.
  The owner and prepared staff must sign in and enroll MFA; staff association
  and role assignment remain separate actions. Newly issued users receive no
  implicit review. A separate disposable browser session
  created a student and issued a staff login; its data is not a real school or
  business review. Screenshots are in evidence/preview-review.

  The running 5184 preview was also exercised directly in desktop Chrome: the
  owner completed MFA, created a synthetic student and issued a synthetic staff
  login. The staff account remains without an assigned role. The screenshots
  are in evidence/live-preview; this is not persistent or real-school evidence.
  A phone-sized browser subsequently verified owner login/MFA and student
  search/edit; the issued staff login reached password replacement without
  consuming the temporary password. Mobile header spacing was fixed and checked
  at 320/390 px. Staff role assignment remains separately reviewed.

- Foundation readiness now checks migration checksums as well as names, and the
  web server rejects backend URLs with unsupported paths. Foundation readiness
  was exercised by the passing preview/browser runs; malformed path rejection
  and real startup acceptance are separate. Readiness is not workflow acceptance.

- School workspaces recheck access context on tab visibility return. An
  unchanged context preserves drafts; the workspace is hidden while checking.
  A changed or failed check clears the workspace and can discard pending drafts.
  Browser validation, platform-only views and continuously visible tabs remain
  open.

- An unconfirmed sign-out now shows a retry and retains its random idempotency
  key across reload in tab session storage. The connected preview browser test
  verified a lost response and reload with the same key. Storage-disabled
  behavior and independent provider logout remain open.

- The family child collection now returns safe denial when its module profile
  is blocked rather than presenting an empty list, and does not read child
  sources in that case. The shared gate extraction and this behavior are
  untested; portal profile mapping and independent owner review remain open.

- Evidence startup checks its actual database user against the configured,
  runtime and migration users, plus target and migration history. This has not
  been tested; proxy/tunnel identity, worker-role separation and full evidence
  readiness remain unverified.

- Runtime, worker and evidence startup and grant setup reject membership in
  privileged and application-table owner roles. The configured PostgreSQL
  runtime account passed the check and actual backend startup; the rollback-only
  migration/grant test also passed. Adversarial membership cases and evidence/
  worker startup remain unverified. This is not an audit of all direct grants.

- Startup and deployment smoke now reject differing database names and, when
  available, server addresses/ports before migration. Startup compares histories
  before listening. These checks cannot prove target identity through all
  proxies or tunnels and may reject alternate routes. Startup succeeded against
  configured PostgreSQL; pooler and alternate-target cases remain unverified.

- Backend startup now checks the actual authenticated runtime account before
  migration and grant setup, and grants that account rather than the URL's
  username text. Actual PostgreSQL startup passed; complete target-identity and
  deployment acceptance remain open.

- Development fixture URLs now reject query/fragment overrides and require a
  simple local test-named database. A local tunnel can still reach a remote
  database, so synthetic-only isolation must be established separately. The
  bootstrap already serializes its own runs; other writers and concurrency
  remain unverified. No tests have run for the tightened URL guard.

- Deployment smoke now compares migration names and checksums and labels its
  result as infrastructure-only. It still applies migrations and can alter
  grants; target identity, authenticated workflows, UI and deployment
  acceptance remain unverified. No tests or real-database checks have run for
  this change.

- The family UI no longer offers the closed combined progress-and-fees action.
  No browser validation has run; current profile mapping still blocks family
  access and separate authorised projection owners remain required.

- Generated contracts include `tenant_access_profiles` from migration 0058
  and preserve private session proof. The inventory counts are source-manifest
  declarations, not a check of any live database or evidence of acceptance.

- Family overview is now explicitly closed at the HTTP service and its SQL
  execution privilege is revoked by application/evidence grant setup. Existing
  database grants are unaffected until that setup runs; inheritance and actual
  role state remain unverified. Purpose, payer and module checks are still
  required before reopening; separate portal paths remain profile-blocked.
- Development bootstrap now rejects a school name already used by another
  school code in its transaction. Concurrency and database-level uniqueness
  remain unverified; this is not a real-school provisioning workflow.

- Review fixes in progress: identity request failures clear password inputs even
  when revealed; development fixture provisioning now requires an explicit
  acknowledgement and a local test-named database. Neither change has been
  tested. The guard cannot prove the target contains only synthetic records;
  duplicate-school behavior remains unresolved. See the latest handoff.

- Employee onboarding: isolated desktop/phone browsers now cover local owner
  and staff MFA, issue/reset/retry, password replacement, reviewed invitation
  acceptance, separate role grant and revocation. Forward 0062 adds exact
  school-issued local eligibility; PostgreSQL tested only the private helper in
  a rolled-back transaction. Actual reviewed policies/roles, production
  security review, real-PostgreSQL owner flows and concurrency remain open.
  Migration 0062 is now applied; an issued login still does not assign a role.
- Organisation-admin workspace UX: a newer top-bar/account disclosure and
  school-card layout were visually inspected in the desktop in-memory preview
  but have not had automated, phone, keyboard, screen-reader or contrast
  validation. Earlier setup actions, hints and form behavior had separate
  desktop/phone fixture evidence before this layout change. Browser timezone
  data may differ from the server and can reject a server-valid zone; revisit
  authoritative field-specific validation without weakening the server check.
  Presentation work does not complete staff, academic, parent, payment, book or
  transport workflows.
- Profile-aware access: fresh contexts now omit role permissions outside the
  assigned profile, and isolated desktop/phone checks cover profile assignment
  and removal after reload. Mid-session profile removal without a fresh context,
  all consumers and real PostgreSQL remain unverified. A profile still grants
  no role and approves no policy.
- School activation: an isolated desktop/phone fixture verifies immediate
  school/year activation with synthetic independent reviews and prerequisites.
  The older 5181 preview school was draft; the 5184 registry school is active
  fixture data. Actual reviewed activation policy, calendar, accounting assignment
  and activation authority are not established by either preview.
- Complete local platform onboarding for actual use: the platform-only
  password/MFA owners, UI and 24-hour local bootstrap have focused test evidence.
  A rolled-back PostgreSQL browser fixture completed reviewed onboarding with a
  synthetic security reviewer and binding, not a real approval or bootstrap.
  Migrations are applied and a rollback-only PostgreSQL browser retest passed;
  reviewer provisioning, factor-loss recovery, interactive bootstrap,
  concurrency and remaining contract reconciliation remain open.
- Complete the first school-to-student/enrolment journey with actual reviewed
  prerequisites; isolated school/campus creation and a separate reviewed
  enrolment lifecycle fixture are partial evidence. The enrolment fixture
  creates the initial placement through HTTP rather than its browser form.
- Attendance, marks and fees: a synthetic reviewed fixture covers a desktop
  attendance register, result publication, fee mapping, payment and reversal;
  phone evidence covers navigation and overflow only. Real policy setup,
  integrated source records and a complete school journey remain open.
- Review family overview's academic, payer and module-profile gates before
  resolving the portal/profile mismatch; do not enable it by broadening access.
- Validate the explicit attendance-marking change in a focused browser journey.
- Review the remaining generated contract delta and refresh the inventory
  counts. The existing counts below remain historical.
- Restrict development provisioning to disposable synthetic environments; its
  target isolation and duplicate-school behavior remain unresolved.

The dated overlays below are a historical record. When they conflict, use
[STATUS](../../STATUS.md) and this priority list, not an older overlay.

Shared UI overlay (2026-10-28): all current screen modules now consume the common DOM/component layer, directly or through setup's injected constructor. New `components.css` standardizes navy/lavender tokens, spacing, buttons, fields, feedback, empty states, cards and tables; school and family tables share one renderer. Static serving includes this stylesheet. JavaScript syntax checks passed; automated suites/browser acceptance were not run. This adds no catalogue operation and changes no inventory count. Generated inventory remains deferred for the existing `tenant_access_profiles` canonical-schema mismatch; preserve this overlay on regeneration.

Record-card UX overlay (2026-10-28): setup lists now consume shared `recordCard` and `statusBadge` primitives with separate identity/status areas and grouped permitted actions. Short action labels retain record-specific accessible names; existing authorised captions and school shortcuts use card slots. No operation/count change; tests/browser validation were not run. Retain this note when the existing canonical-schema inventory blocker is repaired and the report is regenerated.

Record-filter UX overlay (2026-10-28): setup record lists use the shared `recordFilterToolbar` component with persistent labels, conditional reset, loaded-count feedback, keyboard focus restoration and phone-friendly controls. Existing student/guardian search access checks remain; this adds no catalogue operation. Tests/browser validation were not run. The generated inventory retains the existing `tenant_access_profiles` reconciliation blocker; preserve this overlay on later regeneration.

Workspace UI overlay (2026-10-28): the school overview, selected-organisation control, contextual desktop/phone navigation, setup placement and workspace deep-link reload were improved in frontend code. This does not add a catalogue operation or complete a feature. No browser or automated validation was run. `npm run plan:audit` could not refresh the generated counts because `tenant_access_profiles` appears in the installed-table manifest but not in the canonical generated schema; existing counts below predate that reconciliation. Retain this overlay when the generator is repaired.

Reusable UI overlay (2026-10-28): `frontend/ui.js` now centralizes action-button and information-card DOM construction for the workspace. Sidebar/mobile navigation, school quick actions and workspace summary cards use the shared primitives; keyboard-focus and reduced-motion styling are shared as well. This is frontend-only, creates no catalogue operation and is untested under the feature-first policy. Preserve this overlay if the inventory is regenerated after the canonical audit mismatch is repaired.

Platform sign-in guidance (2026-10-28): the weak-session onboarding gate now explains the provider sign-in and independent-review prerequisites, with different guidance when provider sign-in is unavailable. The UI change has not been tested or browser-validated; provider configuration and actual strong-session onboarding remain open. This is a manual overlay and will need to be retained if the inventory is regenerated.

The marked table is generated by `npm run plan:audit` when the canonical inputs reconcile. Dated notes outside it record historical evidence and must not be read as current acceptance.

Provisioning safety gap (2026-10-28): local seed, school-admin grant and organisation bootstrap commands can provision privileged access or synthetic effective policies without enforcing an isolated database target. Organisation bootstrap can reset existing credentials and output temporary passwords. These paths are not reviewed production onboarding; see [STATUS](../../STATUS.md) for current handling. This note is a manual overlay and will need to be retained if the inventory is regenerated.

Org X local gate note (2026-10-28): school-data route gating is now closed for the org-admin practical path after bootstrap added organisation-scope `policy_bindings` for effective setup/registry policies. In-session manual flows now save guardian, student and guardian-link records, and enrolments list/create surfaces load.

Org X remaining gap note (2026-10-28): repeated org bootstrap runs currently duplicate school records for the same tenant, which inflates school cards/module entries and should be corrected with deterministic school upsert behavior. Enrolment-save proof remains pending prerequisite programme/year/section setup in this pass.

Runtime seed note (2026-10-28): `DATABASE_URL` uses restricted role `myschool_runtime`; direct inserts into core seed tables (users, organisations, memberships, operator bindings) are denied by design. Use trusted owner/bootstrap paths for multi-user and organisation seed data.

Historical seed note (2026-10-28; superseded by the provisioning safety review): `npm run db:seed:e2e` provides a privileged baseline seed, but isolation and safety on a configured database are not established. Use disposable synthetic environments only.

Platform-admin-first local bootstrap note (2026-10-28): `npm run db:bootstrap:org` now provides a one-pass privileged path for the requested org rollout scenario (org + profile + multi-school shells + org-admin phone login + setup capability/policy readiness). This closes the local manual multi-step setup gap but remains a trusted command path, not a complete in-product platform onboarding UX.

Scope verification note (2026-10-28): local login/scope evidence now includes a school-scoped user in the same org. `npm run audit:org-scope -- --tenant-id <id> --admin-login ... --school-login ...` verifies org-admin access-context shows all org schools while school-user access-context is constrained to one school.

Multi-school baseline note (2026-10-28): the seed command now creates two deterministic active schools (`E2E-S1`, `E2E-S2`) under the same organisation to support multi-school model checks. School records exist, but setup/operations still require reviewed school-level role/capability/policy grants.

School-admin setup execution gate (2026-10-28): after provisioning canonical setup capabilities, school-admin workspace now shows two schools and school-specific module entries. Setup CRUD endpoints are still blocked under current basic-auth/policy state; full manageability requires authenticator-verified setup authority and approved setup policy path. UX now states this gate explicitly in the setup pane.

School-admin setup execution update (2026-10-28): local seeded path now bootstraps the missing setup policies and tenant module profile (`complete`) through `db:grant:school-admin`, and setup list/create screens execute for both seeded schools. Multi-school entity visibility and per-school module routing are now validated in browser. Remaining work for this area is production-grade reviewer/provider path evidence, not local seeded access.

<!-- BEGIN GENERATED CATALOGUE PROGRESS -->
## Full target and first milestone

The target covers all 24 groups. Phase 1 first delivers one-school setup, employee access, student registration and placement, attendance and published results, fees/payments, and verified parent views. See [Phase 1 plan](../delivery/60_Phase1_School_ERP_Plan.md). Generated snapshot: **104 installed table declarations** and **142 catalogue operations counted as implemented**. These are inventory counts, not acceptance.
Scope: Deliver all 24 target groups in dependency order. Phase 1 Essential School ERP (document 60) is the first milestone. Responsive web precedes optional mobile, and provider selection remains deferred. Railway database and local runtime foundations exist; authenticated release and production deployment require separate evidence.

## Delivery stage

Railway database and local services have foundation evidence. Feature acceptance, live identity configuration and production deployment require their own checks; synthetic users and approvals remain isolated.

## Platform Bootstrap

Local and external operator bootstrap and platform-only local MFA have partial isolated evidence. Migrations and actual independent reviewer provisioning, recovery, concurrency and deployment remain open; see the latest handoff.

## Full catalogue progress

The target catalogue contains 316 tables and 1215 operations; 212 table declarations and 1073 operations are not counted as implemented. Counts do not establish completed workflows.

| Module | Planned stage | Tables installed/catalogue | APIs counted implemented/catalogue | Partial screens |
|---|---|---|---|---|
| F01 Governance | R1A | 9/14 | 17/66 | 4 |
| F02 Access | R1A; SSO/offline R4 | 29/38 | 0/61 | 0 |
| F03 Registry | R1A; group transfers R4 | 17/22 | 27/67 | 4 |
| F04 Academics | R1A; timetable R3 | 8/15 | 21/64 | 5 |
| F05 Workforce | R1A; leave R3 | 2/9 | 0/39 | 0 |
| F06 Attendance | R1A | 5/5 | 6/17 | 0 |
| F07 Fees | R1B | 3/18 | 15/81 | 0 |
| F08 Payments | R1B | 3/18 | 4/77 | 0 |
| F09 Assessment and support | R1C; support R3 | 3/18 | 8/70 | 0 |
| F10 Documents | R1B–C | 4/9 | 0/25 | 0 |
| F11 Communication | R1C | 5/5 | 0/12 | 0 |
| F12 Admissions | R2 | 6/7 | 0/28 | 0 |
| F13 Parent service | R2 | 0/8 | 0/26 | 0 |
| F14 Learning | R3 | 0/6 | 0/20 | 0 |
| F15 Media and website | R2 | 0/15 | 0/58 | 0 |
| F16 Procurement and inventory | R3 | 0/23 | 0/96 | 0 |
| F17 Library | R3 | 0/6 | 0/31 | 0 |
| F18 Transport | R3 | 0/10 | 0/41 | 0 |
| F19 Boarding and meals | R3 | 0/13 | 0/54 | 0 |
| F20 Health | pilot decision or R3 | 0/6 | 0/29 | 0 |
| F21 Payroll and accounting | R4 | 0/14 | 0/66 | 0 |
| F22 Reporting | basic R1; group R4 | 0/3 | 0/9 | 0 |
| F23 Migration and integrations | imports R1; connectors R4 | 3/15 | 0/38 | 0 |
| F24 Commercial | R1 if sold; enterprise expansion later | 7/19 | 0/61 | 0 |

Next dependency order:

- Complete the fresh first-school-to-parent proof journey with reviewed identity, contact, guardian link and account sources once provider configuration is selected.
- Validate current authority, version and ledger behavior on isolated real PostgreSQL connections before Phase 1 acceptance.
- Implement actual applicant consent evidence and retention execution, then the reviewed admissions enquiry owner/API/responsive consumer; only then progress to applications and offers.
- Continue the remaining target groups with owner-specific forward migrations, typed APIs, responsive consumers and evidence; do not count generated contracts as implementations.

Complete catalogue IDs and outstanding tasks are in [feature-gaps.json](feature-gaps.json). Provider/database setup and frontend deployment remain final-stage items.
<!-- END GENERATED CATALOGUE PROGRESS -->
## Manual overlay — school administrator login UX (2026-10-28)

The local username/password consumer was reviewed against planning documents 66
and 69. The identifier copy now matches the canonical username contract, and
password fields use a shared accessible visibility control. This is presentation
only: it does not add verified phone login, recovery, MFA recovery, membership,
role assignment or school authority. Inventory counts and the known
`tenant_access_profiles` canonical-schema audit blocker are unchanged.

## Manual overlay — shared action sizing (2026-10-28)

Entry retry, organisation sign-in and sign-out now use the shared action
component variants and 44px target. This is presentation-only; shell-specific
tile/quick-link/record-flow layouts remain separate because their interaction
patterns differ. No inventory, contract, API, RBAC, schema or deployment state
changed. Browser cascade acceptance is still open.

## Manual overlay — shared empty-state adoption (2026-10-28)

Workspace and guardian account views now use the shared empty-state component
for unavailable and zero-record branches. This does not change feature
eligibility, hidden data, route authorization or API projections. Inventory and
the known canonical `tenant_access_profiles` audit blocker are unchanged;
phone/browser visual acceptance remains open.

## Manual overlay — shared page-heading adoption (2026-10-28)

Guardian account, evidence and purpose screens now use the reusable page-header
component for subsection headings. This is presentation-only and does not alter
feature eligibility, private projections or contracts. Browser spacing and
hierarchy acceptance remains open; inventory counts and the canonical-schema
audit blocker are unchanged.

## Manual overlay — shared form-field adoption (2026-10-28)

Guardian/account/evidence/purpose forms now use the shared labelled-field
component. This changes presentation and accessibility wiring only; it does not
grant access or alter private projections, APIs or contracts. Phone-width field
alignment remains a browser acceptance item; inventory and canonical audit state
are unchanged.

## Manual overlay — login UI browser evidence (2026-10-28)

Disposable local-login desktop/phone coverage passes after aligning selectors to
the canonical Username label. MFA follow-up remains unaccepted because its
post-setup navigation wait times out; do not infer complete MFA acceptance from
the login pass. No inventory, contract, database or deployment state changed.

## Manual overlay — staff credential form standardization (2026-10-28)

Staff credential issue/reset and role-assignment forms now use shared field,
password and heading components. This is presentation/accessibility only; it
does not grant staff roles or alter school scope. Local-login browser evidence
passes; staff-access browser acceptance remains open.

## Manual overlay — invitation/enrolment form standardization (2026-10-28)

Staff invitation and enrolment lifecycle controls now use shared form, heading
and empty-state components. This remains presentation-only and does not grant
roles, change enrolment authority or alter retry semantics. Local-login browser
evidence passes; invitation/enrolment browser acceptance remains open.

## Manual overlay — platform onboarding form standardization (2026-10-28)

Platform onboarding uses shared field/password/header/empty-state components;
strong assurance and independent review remain required. This is presentation
only and does not create accounts, roles, policies or organisations by itself.
Login browser evidence passes; onboarding browser acceptance remains open.

## Manual overlay — school operations UI standardization (2026-10-28)

Operations sections now use shared headings and empty states. This changes only
presentation and does not alter permissions, financial/attendance commands,
receipt data or private projections. Login browser evidence passes; school
operations browser acceptance remains open.

## Manual overlay — family portal UI standardization (2026-10-28)

Family child details now use shared nested headings and empty states. This is
presentation-only and does not broaden family access or reveal unpublished
records. Login browser evidence passes; family-portal browser acceptance remains
open.

## Manual overlay — setup view UI standardization (2026-10-28)

Setup screens now use shared headings and guardian-contact empty states. This is
presentation-only; route authorization, private projections and draft/version
rules are unchanged. Login browser evidence passes; setup browser acceptance
remains open.

## Manual overlay — MFA form standardization (2026-10-28)

Authenticator enrollment and verification now use shared field/password controls
without broadening the flow. MFA recovery and post-setup navigation acceptance
remain open; login browser evidence passes. No inventory, contract, database or
deployment state changed.

## Manual overlay — guardian-link decision form standardization (2026-10-28)

Guardian-link lifecycle controls use shared fields for decision/reason input.
This is presentation/accessibility-only and does not change guardian authority,
purpose invalidation or verification gates. Login browser evidence passes;
guardian-link browser acceptance remains open.

## Manual overlay — staff access UI standardization (2026-10-28)

Reviewed staff-role assignment uses shared heading/empty-state components. This
does not grant roles or alter permission ceilings. Login browser evidence passes;
staff-access browser acceptance remains open.

## Manual overlay — remaining guardian empty states (2026-10-28)

Guardian purpose and evidence no-record branches use shared empty states. This
does not alter family access, evidence authority or private projections. Login
browser evidence passes; guardian-purpose/evidence browser acceptance remains
open.

## Manual overlay — family empty-state de-duplication (2026-10-28)

The family no-children branch now has one visible empty-state message while
restricted/access-loss statuses remain live. Presentation-only; login browser
evidence passes and family browser acceptance remains open.

## Manual overlay — workspace card heading standardization (2026-10-28)

Workspace cards use shared heading components; this is presentation-only and
does not alter school visibility, route authorization or quick actions. Login
browser evidence passes; workspace browser acceptance remains open.

## Manual overlay — invitation status standardization (2026-10-28)

Staff invitation statuses use the shared textual badge component. This does not
alter invitation eligibility, role assignment or private data. Login browser
evidence passes; invitation browser acceptance remains open.

## Manual overlay — evidence review refresh refactor (2026-10-28)

The checked-evidence review UI clears its empty-state slot on refresh and
renders at most one empty card for a successful empty response. Browser and
accessibility acceptance remain open. No inventory or contract counts changed;
the canonical `tenant_access_profiles` audit blocker remains unresolved.

## Manual overlay — browser audit and manual guide (2026-10-28)

Document 71 records persona journeys and all target groups. The current isolated
browser suite passed 2/17, with 15 failures before or during feature entry,
including tenant_access_profiles SQL 42501 in family overview. No feature group
is accepted from these results; inventory counts and canonical audit blocker
remain unchanged.

## Manual overlay — isolated UI gap investigation (2026-10-28)

Managed sign-in loses setup deep links; the fixed backend return allowlist must
remain protected while a constrained return design is reviewed. Phone sticky
navigation may overlap content. Focused synthetic family component browser test
passes after updating its stale empty-state expectation; family identity/proof
and other failed workflows remain unaccepted. Screenshots are in the separate
`ui-audit-2026-10-28` folder. Inventory and canonical audit status unchanged.

## Manual overlay — deep-link and restricted evidence fixes (2026-10-28)

Recognised managed-login routes restore in a single tab after authenticated
membership lookup; mobile nav no longer overlays workspace content. Focused
browser checks pass. Evidence-role profile-key read is column-limited and
tenant-RLS constrained, with isolated denial checks. Family overview remains
blocked by portal permission module versus feature-profile ID mapping. Inventory
and canonical-schema audit remain unchanged; no release acceptance is implied.

## Manual overlay — workspace screenshot UX review (2026-10-28)

Workspace navigation and context layout were refined after inspecting synthetic
desktop/phone screenshots. Focused layout diagnostic passes, but the fixture
stops at the assurance/policy gate; populated forms, other personas and the
separate portal authorization mismatch remain open. No inventory change.

## Manual overlay — local school-owner UX journey (2026-10-28)

Disposable desktop/phone local-owner UI reaches the school setup gate after
password replacement and MFA. Setup is denied by current access/prerequisites;
school creation and real reviewed onboarding remain unproven. Login visual and
accessibility improvements have focused 2/2 browser coverage. No inventory or
contract changes.

## Manual overlay — local owner school and campus journey (2026-10-29)

An isolated local owner with a synthetic profile/policy binding created a draft
school and active campus on desktop/phone. Screen shortcuts now follow existing
list predicates and required inputs are visibly marked. This is not a real
review, deployment or complete school-to-student proof; no inventory or contract
snapshot changed. Portal/profile mapping and broader acceptance remain open.

## Manual overlay — attendance explicit marking (2026-10-29)

The attendance editor no longer defaults unknown rows to Present; browser
validation of explicit marking and bulk choice is pending. Family overview's
results and fee/payment projections need source-authority and profile review
before the existing portal mismatch is opened. No inventory count changed.

## Manual overlay — single progress location (2026-10-29)

This file is the single current catalogue-progress page. Its numerical snapshot
remains stale until the canonical schema/manifest audit blocker is repaired.
The generator now targets delimited sections and retains manual notes; that
change has not been tested or run in this slice.

## Manual overlay — disposable manual preview (2026-10-29)

One synthetic local school-owner account is available while the in-memory
manual preview process runs; it is not an all-role acceptance environment.
Document 71 records role-by-role prerequisites and gaps. No catalogue progress
or production deployment state changed.

## Manual overlay — preview credentials (2026-10-29)

Document 71 identifies the single synthetic owner username and explains how to
obtain the per-run temporary password. Platform, staff and family test logins
are not provisioned in the current manual preview; all-role manual testing
remains a gap. No catalogue or deployment state changed.

## Manual overlay — local-first platform direction (2026-10-29)

OIDC can be explicitly disabled in source while local sign-in remains available;
the switch has not been tested. Local platform-admin bootstrap and platform
owners still need the scoped MFA implementation in document 72. No account,
role, independent review or full platform journey is created by this switch.
# Validation status — 2026-10-30

- 690 distinct canonical DTO/command boundary cases pass (`coverage-500-input.test.mjs`).
- Activation, RBAC/student/ERP and calendar focused suites pass after fixture/grant repairs.
- Remaining gaps are unchanged: browser and real-PostgreSQL release evidence, family/payer owners,
  independent reviewer provisioning, MFA recovery, and the unreleased library/transport groups.
