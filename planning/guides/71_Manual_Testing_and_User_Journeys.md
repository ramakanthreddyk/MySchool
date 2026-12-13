# MySchool manual testing and user journeys

Use the role steps below. Each checklist result applies to its recorded date and scope. See [STATUS.md](../../STATUS.md#current) for the latest evidence.

Use [STATUS.md](../../STATUS.md) for current operating instructions and recorded results, and [74 Fixed MVP Scope](../delivery/74_Fixed_School_ERP_MVP_Scope.md) for requirements. This existing guide is the reusable four-role checklist. Code and routes establish where to look, never that a feature works.

## Using the checklist

| Status | Meaning |
|---|---|
| Verified | Explicit configured-account UI evidence exists in STATUS for the limited action stated. It was not repeated during this review. |
| Partial | Only part has evidence, or access depends on a narrow TEST-only path. Read the qualification. |
| Not tested | Sufficient current manual evidence was not found. A screen or automated fixture is not manual acceptance. |
| Unavailable | No supported UI journey was identified, or the feature is outside the fixed MVP. Backend code may still exist. |

Every row is a checklist item. For a future requested pass, record date, row ID, role, result and short blocker in STATUS.md. Keep the actual testing date separate from this review date. Do not copy old PASS results as a new run.

**Run this checklist when testing is requested.** The original Student Enrolment Test 3 lacked a suitable fixture. The separate 30 November configured-account walkthrough verified new enrolment through published results. Create, save, submit, publish, reset, suspend and payment actions change persistent data. Use designated synthetic test records when a testing pass is requested. Reuse existing records for read checks. Never repeat an existing payment, notice or timetable creation merely to check that it remains visible.

## Starting and switching roles

1. Use **http://localhost:5173**. For a requested testing session, the environment owner starts the app with `npm run dev` from the repository root if needed. Backend port is 3000. Reuse an already running app; do not pick spare ports or a separate preview. Startup can apply pending migrations to TEST.
2. Obtain the matching credentials privately from `.env.runtime`. Never copy values into this guide, screenshots or notes.
3. Sign in, select the assigned organisation if asked, and check the school name before each action. Most existing school examples use **E2E School One**.
4. Sign out before changing roles. If login fails, record the blocker; do not reset a shared password to continue.
5. If a menu, permission or required record is missing, stop that row and record it. Do not grant yourself access, invent evidence or edit database records to make a check pass.

| Role | Credential variable pair | Boundary |
|---|---|---|
| Platform Admin | `TEST_USERNAME` / `TEST_PASSWORD` | Organisations, Organisation Admins, module profiles and school plans; no automatic school-record authority. |
| Organisation Admin | `TEST_USERNAME_ORGADMIN` / `TEST_PASSWORD_ORGADMIN` | Permitted schools and operations in their own organisation, not platform management. |
| Teacher | `TEST_USERNAME_STAFF` / `TEST_PASSWORD_STAFF` | Current assigned classes and subjects, not general administration or finance. The staff account is now a Teacher. |
| Parent | `TEST_USERNAME_PARENT` / `TEST_PASSWORD_PARENT` | Linked children and permitted published information; no school or financial writes. |

The fixed MVP uses Organisation Admin for school administration and keeps students as school records. The application also supports a distinct school-scoped Admin role. Earlier TEST-only Parent workarounds appear in the dated evidence. Use ordinary role and relationship checks for new walkthroughs.

## Finding features in the UI

Use app links and buttons. Do not type or guess record identifiers. Visibility depends on current access; a visible button does not prove permission.

| Area | Navigation | Route reference checked in source |
|---|---|---|
| Platform | Platform administration → Overview / Add organisation / Organisations / Features & access / Plans & limits | `/platform/onboarding`; sections use `#overview`, `#create`, `#organisations`, `#modules`, `#plans` |
| School home | Organisation → school card | `/tenants/{organisation}/workspace?school={school}` |
| School operations | School tools → select school / Open school operations → work area | `/tenants/{organisation}/workspace/staff/{school}`; panels: `schedule`, `attendance`, `assessments`, `fees`, `payments` |
| Staff | Staff directory → Staff & roles or login actions | School operations path followed by `/users` for staff management |
| Setup | School setup / Open school setup → permitted record type | Existing setup routes for schools, academic years, programmes, grades, sections, students, guardians, guardian links and enrolments |
| Family | Family → child → Attendance / Results; fees and notices where permitted | `/tenants/{organisation}/family`; child views under `/children/{child}/attendance` or `/results` |

Fees, receipts and notices also use embedded views, not necessarily separate URLs. A restricted Org Admin can land on **Academic years** rather than a school-detail screen; this was the recorded school-setup routing correction.

## Shared checks

| ID / what the user can do | Where | Manual steps | Expected result | Current status |
|---|---|---|---|---|
| S1 Sign in | Sign-in screen | Sign in as each role; choose organisation if asked; check identity and destination. | Correct permitted workspace opens; Parent can open Family. | **Verified** — configured Platform Admin, Teacher and Parent on 7 December and Organisation Admin on 8 December. |
| S2 Sign out and clear private views | Account menu → Sign out | Open a private record; sign out; use Back and reload. | Sign-in required; private rows and drafts stay hidden. | **Partial** — normal sign-out recorded; full Back/draft checks across all roles need a pass. |
| S3 Replace temporary password | Designated temporary account's sign-in | Follow required replacement; sign out; sign in with new password. | Replacement precedes workspace access; new password works. | **Verified** — Teacher and new browser-verification Org Admin. Do not reset a shared account to repeat. |
| S4 Stay within scope | Navigation and owner-provided restricted test links | Compare menus with role boundary; open supplied out-of-scope link. | No unrelated records or administrative controls disclosed. | **Verified** — specific Teacher, Parent and Org Admin boundaries recorded, not every permission combination. |
| S5 Use phone, keyboard and validation | Each permitted area | Repeat at phone width; tab through controls; omit required field in designated form. | Clear labels/errors; controls reachable; no private diagnostics. | **Not tested** — current four-role manual coverage missing; historical fixtures are separate. |
| S6 Change organisation/school | Context selector / school cards | If authorised for multiple contexts, open one, switch and return. | Records match selected context; private drafts do not leak. | **Partial** — 8 December Organisation Admin pass verified school switching from Fees and Payments. Complete cross-role coverage is open. |

## Platform Admin

The 9 December configured-account pass covered all five Platform sections, reload and sign-out. Isolated desktop and phone journeys covered onboarding, activation and rejection recovery. Use a designated TEST organisation for writes.

| ID / what the user can do | Where | Manual steps | Expected result | Current status |
|---|---|---|---|---|
| P1 Browse organisations/status | Platform → Organisations | Find designated organisation; open details; refresh. | Correct organisation and status persist. | **Verified**. |
| P2 Create organisation and Org Admin | Platform → Add organisation | Create or select the administrator login and create a uniquely named organisation. Assign features and a plan, then use the overview review action to activate it. | Exactly one organisation attached to intended admin. | **Verified** — 12 November browser journey. |
| P3 Assign enabled modules | Features & access | Select approved profile for designated organisation; save; refresh. | Profile persists; corresponding application areas available. | **Verified** for assigning Complete; removal/downgrade not tested. |
| P4 Assign school plan/limit | Plans & limits | Assign approved plan and limit; save; Org Admin creates up to limit and attempts one extra school. | Assignment persists; excess creation rejected without extra record. | **Verified** for new organisation at limit 1. Original organisation's 3-schools/limit-1 discrepancy remains unresolved. |
| P5 Edit organisation | Organisations → details → Save details | Change designated legal name; save; Refresh details. | Saved legal name persists. | **Verified** for legal name; other fields not tested. |
| P6 Suspend/reactivate organisation | Organisations → details | Suspend designated organisation; check its Admin session; reactivate and check again. | School access stops during suspension and returns after reactivation. | **Verified**. Permanent disable/closure not tested; ordinary UI path unconfirmed. |
| P7 Disable/enable Org Admin login | Organisations → administrator controls | Disable designated admin; try sign-in; enable and sign in again. | Existing session ends; disabled login fails; enabled account regains its existing scope. | **Verified**. |
| P8 Reset Org Admin password | Organisations → Reset password | Reset designated admin; try old password; use new temporary password and replace it privately. | Old password/session invalid; temporary password requires replacement. | **Verified**. |
| P9 View platform summaries | Platform → Overview | Compare organisation/status/school totals with directory and plan rows. | Totals agree with permitted records. | **Not tested** — summary code exists; current manual reconciliation absent. |
| P10 Manage organisation permissions | Features & access | Inspect profile controls; look for separately supported permission editing without changing grants. | Only supported controls offered; missing editor recorded. | **Partial** — profiles verified; arbitrary permission editing not established. |

## Organisation Admin

| ID / what the user can do | Where | Manual steps | Expected result | Current status |
|---|---|---|---|---|
| O1 Create school | School setup → Schools → Create school | In designated organisation with capacity, enter unique name/code and settings; save; sign in again. | One school persists within limit. | **Verified** — new browser-verification Org Admin, 12 November; not every Org Admin necessarily has school-create permission. |
| O2 Configure academic structure | Open school setup → Academic years / Programmes / Grades / Sections | Open current year/section; in requested write pass create/edit designated year, class and section; reload. | Valid dates and links; records remain in selected school. | **Partial** — 2026-2027 and Section A reads verified; current create/edit chain not established. |
| O3 Manage subjects/teacher assignments | School tools → Schedule and workload → Teaching assignments | Inspect teacher/class/subject; in designated write pass add allowed assignment; reopen. | Correct assignment and effective dates persist. | **Partial** — existing Mathematics assignment read verified; current manual create/subject-management evidence missing. |
| O4 Create/read timetable | Schedule and workload → Weekly timetable | Read existing slot; in designated pass add nonduplicate slot and reload; attempt overlap only when requested. | Slot persists; teacher/section overlaps rejected. | **Verified** — Monday 09:00–09:45 Mathematics, Class 6/A, school timezone Asia/Kolkata; create/reload recorded, with separate conflict checks. |
| O5 Add Teacher login/role | Employee credentials / Manage staff | Create designated employee login; separately assign eligible school role; Teacher signs in. | First-password replacement; assigned school scope only. | **Partial** — existing Teacher login/role/access recorded; current repeatable Org Admin issuance-to-role manual sequence needs confirmation. |
| O6 Reset staff passwords; add other employees | Employee credentials → Reset a staff password; Manage staff | Reset designated school-issued account and follow replacement; check nonteacher creation if offered. | Old credentials/session invalid; intended employee scope retained. | **Not tested** — reset form exists; current manual reset and driver/other employee journeys lack evidence. |
| O7 Register/edit student | School setup → Students → Create student / student detail | Create synthetic student; edit permitted fields; save; search and reload. | Exactly one correct school-scoped student persists. | **Partial** — existing directory verified; current create/edit journey not established in retained STATUS. |
| O8 Admit/enrol student | Students / Enrolments | Register designated student; choose valid year/section; follow offered lifecycle actions; reload. | Active placement in intended class; student appears in roster. | **Verified** — the configured-account journey on 30 November created, approved and applied a non-billable enrolment and verified the roster after reload. |
| O9 Create Parent login | Parents & guardians → Guardian directory → guardian details → Parent login | Create a login for the guardian and selected school. Have the Parent replace the temporary password at first sign-in. | Parent login works with no staff access; linking separate. | **Verified** — see the 24 November connected Student → Parent walkthrough. |
| O10 Link Parent/children | Parents & guardians → Student links → relationship details | Select the issued Parent login for the same guardian and school, enter a reason, and confirm the relationship. Check Family under the Parent login. | Only intended linked children appear; no school-wide access. | **Verified** — the 24 November connected walkthrough used ordinary Organisation Admin confirmation with legacy TEST switches off. Family access requires confirmation beyond a Pending registry link. |
| O11 Manage attendance | School tools → Attendance | Select class/date; inspect register; on designated session mark/submit; reload. | Correct roster/status persists; Parent sees linked child's entry. | **Partial** — 12 November Admin read of the same Teacher-submitted register PASS; Admin writes/corrections remain untested. |
| O12 Create exams/manage marks/publish | School tools → Assessments and results | Create designated exam; enter marks as permitted; follow offered review/publish; reload; Parent checks result. | Valid marks persist; Parent sees published results only. | **Partial** — 12 November Admin review/publish of Teacher-entered marks and Parent visibility PASS. Admin creation, corrections and grade-only variants remain untested. |
| O13 Set fees/assign charges | Fees → Fee structure / Assign fees | Inspect existing mapping; in designated pass create/select allowed item, preview mapping, save once. | Intended enrolled students charged correct currency/amount/due date. | **Partial** — Test 4 Section A preview and one distinct-period assignment/charge PASS; wider fee-item create/edit authority not established. |
| O14 Record payment/read receipt/dues | Payments and receipts → student → statement | Inspect statement; in designated pass record approved synthetic payment once; open receipt; reload. | One payment reduces dues once; correct receipt. | **Verified** — INR 12,000 assigned / 1,000 paid / 11,000 outstanding, receipt R-00000001. Do not repeat payment. Reversal/refund not included. |
| O15 Send notice to parents | Student detail → Send notice to parents | Inspect existing notice; in designated pass send unique academic notice; Parent opens School notices. | Intended linked Parent sees exact message once after reload. | **Verified** — existing “E2E School One — Parent portal update”. Bulk announcements, automatic fee reminders and email/SMS not tested. |
| O16 Read/print/export reports | Payments and receipts → student reports; student profile / Analysis | Select class/dates; open attendance/progress/fee output; try offered print/CSV; compare sources. | Correct scope, dates and totals; no unrelated children. | **Partial** — Test 5 attendance/progress values, print previews and filtered class CSV PASS; other report types remain unverified. |

### Org Admin browser pass (read-focused run, E2E School One)

Login: `e2e.orgadmin`, organisation E2E School Org, active school E2E School One. No data was created, edited or deleted in this run. Credentials are not recorded here.

**Closure status (2026-11-14):** the four original findings are **closed** with PASS evidence: fee items Actions (permission-driven, column removed), fees banner BUG-2 (fixed), academic-year detail 404 (fixed), All-schools setup message (corrected). Pending separately: enrolments list usability follow-up (optional "Not billable" explanation text); the all-schools Schools/Accounting entities permission decision (not a defect); Terms and Campuses under a selected school (unexplained, not verified). Genuinely unfinished tests are listed in the table as **NOT TESTED**.

| Feature | UI path | Manual steps | Expected result | Actual result | Status |
|---|---|---|---|---|---|
| Workspace overview and school selector | Workspace → Overview; Active school | Sign in; read dashboard; switch All schools and E2E School One. | Dashboard totals for the selected school; school sections appear for a single school. | Dashboard shows 2 students, 1 teacher, 2 classes. With All schools selected, School setup now shows "Select a school to manage its setup." (previously "No setup sections are available with your current access"). Selecting E2E School One shows the sections. Root cause: the Org Admin's organisation-scope bindings grant only `campuses.view` and `schools.activate`, with no `schools.list` or `accounting_entities.list`, so the Organisation group is correctly hidden; school-scoped Terms and Campuses also lack list keys. No permissions changed. | **PASS** (All-schools message fixed; the missing Organisation-level list permission is a product/permission decision, not a defect) |
| Academic years list, search, view | School setup → Academic years | Open list; search "2027"; View 2027-2028. | Three years listed; search filters; detail shows the year's data. | List shows 2026-2027 (Active), 2027-2028 (Draft), 2025-2026 (Active). Search works. View shows correct dates. Detail "School" field shows "Restricted or unavailable"; console 404 on the detail page. **Fixed 2026-11-14:** the failing request was `GET /api/v1/tenants/{tenant}/schools/{school}` (404), issued from the reference loop in [setup.js](../../frontend/setup.js) because `academic_years` was not in the context-name branch. The school name is in the Org Admin's access context (E2E School One is listed there), so the detail now reads the name from context. Browser re-check on E2E School One: School shows "E2E School One", no failing requests. No records, permissions or APIs changed. | **PASS** (detail fix verified 2026-11-14) |
| Academic years status filter | School setup → Academic years → Status | Choose Draft; Search; Clear filters. | Draft shows only 2027-2028; Clear restores all three. | Draft returned 2027-2028 only. Clear filters restored all three rows (verified by screenshot). | **PASS** |
| Grades, Programmes, Sections lists | School setup → Grades / Programmes / Sections | Open each; search; status filter; View. | Records for E2E School One; filters and View work. | Grade 6, Standard/STD programme, Sections A (Active), B (Draft, B Active) load; search, status filter and View work. | **PASS** (read only) |
| Students list and create validation | Students → Students; Create student | Open list; open create form; submit with required fields empty; cancel. | Two students listed. Empty required fields blocked; no record saved. | List shows E2E Test Student Two (Prospect) and Ananya (Active). Native "Please fill out this field." shown; cancelled, nothing saved. | **PASS** (create save not tested, by design) |
| Student profile view | Students → Ananya → profile | Open profile; check Overview, Academics, Family and Fees tabs. | Profile and tabs load with E2E data. | Overview shows legal name E2E Demo Student, preferred name Ananya, DOB 2014-01-02, status Active, placement A · 2026-2027. Academics, Family (guardian E2E Parent Guardian) and Fees tabs load. Fees: total 24000, paid 1000, outstanding 23000, matching the BUG-2 banner. Payment history shows receipt R-00000001. **Defect (Low):** Gender shows the raw code "F" instead of a label. Repro: Students → Ananya → Overview → Gender. | **PASS** (Gender label FAIL, Low) |
| Student edit form | Students → Ananya → Edit student (`/students/<id>/edit`) | Open edit; clear Legal name; Save; Cancel; reload. | Required field blocked; no change saved. | School and student number are disabled as expected. Save with empty Legal name stayed on the form (no visible inline error text captured). Cancel and reload: record unchanged (E2E Demo Student). Gender dropdown also shows raw "F" (same Low defect). No valid edit was saved, to avoid changing the test record. | **PASS** (validation and cancel); **FAIL** (Low: raw Gender code) |
| Student search and filters | Students → Students → search, status, academic year, class/section | Search "Ananya"; apply status and class filters; clear. | Matching rows only; clear restores list. | Filter controls present (search, status, academic year, class/section, Search). Search submitted for "Ananya"; result not confirmed in this run. Status and class filters not exercised. | **NOT TESTED** (filters and search result to confirm) |
| Enrolments list | Students → Enrolments | Open list; read placements. | Student name row label; columns Student, Class / section, Academic year, Billing, Status. Billing shows "Billable" or "Not billable" only (no charge claim). Effective dates in the detail view. | Browser check as Org Admin on E2E School One: E2E Test Student Two (A, 2026-2027, Not billable, Active), Ananya (A, 2026-2027, Billable, Active), Ananya (B, 2025-2026, Billable, Ended). Detail shows Effective from 2026-11-10, Effective to Not provided, Billable No. Search, filters, View action kept. Create not used. | **PASS** (list improved 2026-11-14; read only) |
| Guardian links list and detail | Guardians / Students → Guardian links; View | Open list; View first Active row. | Student, guardian, relationship, status and dates shown. | Row shows E2E Test Student Two ↔ E2E Parent Guardian, parent, Active, effective 2026-11-11. Second row not opened. | **PASS** (partial: row 2 and create/edit not tested) |
| School tools hub | School tools | Open hub; check tiles and Manage staff shortcut. | Tiles for each work area. | Schedule and workload, Attendance, Assessments and results, Fees and dues, Payments and receipts, Analysis, and Manage staff all present. | **PASS** (read only) |
| Manage staff create-login validation | School tools → Manage staff | Submit empty create-login form. | Required fields blocked; no login created. | Native validation focused Staff name; nothing written. Locking note says login locking is not yet available. | **PASS** (valid create and reset not tested) |
| Manage staff reset and direct roles | School tools → Manage staff → Reset staff password; Direct school roles | Open reset form and roles region; read current roles. | Forms open; no write without approval. | Reset form present; not submitted (no real credential reset). Direct school roles shows "School access is current", with Seed Teacher selected and MVP Teacher / Seed Teacher in the active staff roles table. Save not clicked. | **NOT TESTED** (write paths deliberately not run; read view OK) |
| Manage staff access region | School tools → Manage staff → Manage staff access → Reload | Click Reload reviewed school access. | Shows current access. | Shows "School access is unavailable. Reload to check your current permissions." Console shows two 409 (Conflict) responses. Direct roles region in the same page reports current. Repro: open Manage staff for E2E School One, click Reload. Cause not traced; no code changed. | **FAIL** (Medium; inconsistent with the roles region) |
| Manage staff invitations | School tools → Manage staff → Invitations | Read the invitations region. | Invitation flow works or is clearly restricted. | Message: "Staff invitations require an independently reviewed school staff access policy. The review workflow is not yet available here." Documented restriction. | **BLOCKED** (documented policy gap, not a permission FAIL) |
| Manage staff login locking | School tools → Manage staff | Read locking note. | Lock control or clear unavailability note. | Note says login locking is not yet available. | **BLOCKED** (documented MVP gap) |
| Guardian links create/edit | School setup → Guardian links → Create (`/guardian-links/new`) | Submit empty form; cancel. | Required fields blocked; no link saved. | Student and Guardian are selects; Effective from is required. Empty Save stayed on `/new`; nothing created; no visible inline error text captured. Cancelled. Guardian link usability gap: list rows show only the relationship label (no student or guardian names). | **PASS** (empty-submit blocked); **FAIL** (Low: rows unlabelled) |
| Analysis report | School tools → Analysis | Open; read defaults; choose report type; Analyse. | Results for the selected range and type. | Loads with From 2026-10-15, To 2026-11-14, Analyse button and four report types. Analyse not run. | **NOT TESTED** (view PASS; results not checked) |
| Notices | Student profile → Send notice to parents | Read the notice form. | Form visible for permitted roles. | Form visible on the profile. Not submitted (no notice sent). | **NOT TESTED** (send not run) |
| Fees: Fee items | School tools → Fees and dues → Fee items | Open tab; read rows and banner. | One active fee; banner consistent with dues. | TUITION-Q1 Quarterly Tuition INR 12000.00 Active; banner now consistent with dues after BUG-2 fix (see below). Actions column removed: the Organisation Admin has no `fee_items.edit` or `fee_items.retire` grant, so no supported action is authorised. Browser check on E2E School One shows the five-column table with no Actions column and no Manage control. | **PASS** (banner fixed in BUG-2; empty Actions column resolved as permission-driven) |
| Fees: Dues | School tools → Fees and dues → Dues | Open tab; read rows. | Due, paid and outstanding match the statement. | Ananya Quarterly 1: 12000 due, 1000 paid, 11000 outstanding, partial. Ananya Manual Test 4 Section A: 12000 due, 0 paid, due. | **PASS** (read only; consistent with O14) |
| Payments and receipts: student list and recent payments | School tools → Payments and receipts | Filter class; search; set dates; Show students; read Recent payments. | Filters work; balances match dues; recent payment listed. | Class filter, search, date defaults, Show students work. Ananya INR 23000.00; E2E Test Student Two 0.00. Recent payment R-00000001 (cash, INR 1000.00, recorded) with View receipt. | **PASS** (read only, no new payment) |
| Payment statement, attendance/progress reports, receipt print | Payments → row actions | Open statement; open reports; print preview. | Correct scope and totals. | Not reached in this run; Test 5 and O14 evidence from earlier runs is reused. | **NOT TESTED** (earlier PASS reused) |
| Attendance, Assessments and results, Schedule and workload, Analysis | School tools tiles | Open each; read existing records. | Existing records shown for the school. | Not reached in this run; earlier evidence (O4, O11, O12) reused. | **NOT TESTED** |
| Employee credentials and account management | Navigation / School tools | Look for a separate employee credentials or account screen. | Screen present for the role, or clearly absent. | No separate employee credentials navigation item was found for the Org Admin. Staff account tools sit under Manage staff (see above). | **BLOCKED** (no separate screen found; confirm whether MVP needs one) |

#### Fee items Actions investigation (2026-11-14)

- **Finding:** the empty Actions cell was permission-driven, not a UI defect. Edit and retire controls render only when `can('fee_items.edit')` or `can('fee_items.retire')` is true. Migration [0079](../../database/migrations/0079_e2e_org_admin_phase1_school_tools.sql) grants the Organisation Admin only `fee_items.list` and `fee_items.view`. The backend `feeItemCommand` would also deny edit/retire to this role.
- **Result:** no supported, authorised action is missing, so the misleading Actions column was removed in [school-operations.js](../../frontend/school-operations.js). The column is now added only when the role can edit or retire items.
- **Browser check (E2E School One):** Fees and dues → Fee items shows Code, Name, Category, Amount and Status only, with TUITION-Q1 listed. No Actions column and no Manage control. No data was written.
- **Not inspected:** the Fee mappings table has a similar Actions column. Left unchanged, as it was out of scope.

#### BUG-2 fix verification — Fees and dues banner (2026-11-14)

- **Feature:** School tools → Fees and dues status banner (the "Fees are current." defect; numbered BUG-4/BUG-5 in the table above).
- **Cause:** the banner text was hardcoded after the Fee items tab loaded and never read the dues data.
- **Fix:** the banner and the Dues table now both read all outstanding `student_charges` (paged) and show "Outstanding dues: INR X across N charge(s)." or "No outstanding dues.". No fee records, calculations, assignments or payments were changed.
- **Steps:** sign in as the Org Admin, open E2E School One, open School tools → Fees and dues, compare the banner with the Dues tab.
- **Expected:** banner shows the outstanding total for Ananya (INR 23000.00).
- **Actual:** banner reads "Outstanding dues: INR 23000.00 across 2 charges." and matches the Dues tab (11000.00 partial + 12000.00 due).
- **Status:** **PASS** (one browser check). Not tested: more than 200 outstanding rows (paging), and roles without `student_charges.list`.

#### School One demo data seed (2026-11-14)

- **Purpose:** E2E School One had fewer students (2) than guardians (14). `npm run db:seed:e2e -- --school-one-demo` adds demo records only, with no test accounts touched.
- **Created:** 20 active students (`S1-DEMO20-01..20`), 20 non-billable enrolments in active section A (2026-2027), 20 guardian links (parent, `pending`), and 3 draft assessments (Mathematics, English, Science) with 20 results each (marks 40–94).
- **Database check (read-only, tenant-scoped):** School One has 22 students (21 active, 1 prospect), 23 enrolments (21 non-billable), 22 guardian links across 14 guardians. Students now outnumber guardians.
- **Verification (2026-11-14, Org Admin browser session, no seed re-run, no publish or approval):**

| Check | Result | Status |
|---|---|---|
| Enrolments list: 20 demo students, all non-billable, Active, academic year 2026-2027 | Browser and DB agree (20 rows, `billable=false`). The Class column shows only the section letter `A`. The grade is "Class 6" (programme Standard), so the label should read "Class 6 / Section A". | **PASS** for billing and rows; **FAIL** for class label (Low, display gap). Repro: School setup → Enrolments, read the Class column. |
| Guardian links: pending links | 22 rows: 20 `pending` and 2 `active`, matching the DB (20 pending across 14 guardians). Rows show only the relationship (`parent`) and status, not the student name. | **PASS** for counts and status; **FAIL** for student name (Low). |
| Assessments: 3 draft demo assessments with 20 results each | Browser (Status = Draft) lists `Demo profile · School One · English / Mathematics / Science`, each with 20 results and status draft. DB matches (60 results, no null marks). Nothing published. | **PASS** |
| Ananya records and fee balance unchanged | Dues table and banner show INR 23000.00 across 2 charges (Quarterly 1, INR 12,000 partial with 1,000 paid, and Manual Test 4 Section A, INR 12,000 due). DB matches. The second charge is the earlier Manual Test 4 assignment (created 2026-11-14 04:35 UTC, before the demo seed). The seed script does not write charges. | **PASS** |

- **Known limitation:** guardian links are `pending` (no verification bypass). Verification is not claimed.
- **Status (initial check):** **PASS** overall for data counts, billing, assessments and Ananya's balance. **FAIL** for two display gaps (Class column shows section only; guardian rows lack student names).

#### Fix Two Display Issues re-verification (2026-11-14, Org Admin browser, no records changed)

| Check | Result | Status |
|---|---|---|
| Enrolments → Class column | All 20 demo rows read "Class 6 / Section A". Billing "Not billable", status Active. No "Unavailable" fallbacks. | **PASS** |
| Guardian links → Student, Guardian, Relationship, Status | Columns render as specified. Student names show for all rows (for example "Demo Sara Cloud", "Demo Kai Pine"). Relationship shows `parent`; status shows Pending or Active. The active link shows the guardian name "E2E Parent Guardian". | **PASS** for student, relationship and status |
| Guardian name on pending rows | Shows "Unavailable with current access". The Org Admin cannot read those guardian records in this view. | **Restricted** (authorisation, not a FAIL). Not expanded, per the no-new-permissions rule. |

- **Note:** "Demo Kai Pine" appears on two pending rows. This is two guardian links for one student, and it is not a display defect. Confirm against data if needed.
- **Status:** **PASS** for both display fixes. Guardian names on pending links remain restricted by current access.

### Realistic school simulation (2026-11-14, partial)

**Setup (seed run once, TEST database, no publish, no fee charges):** `npm run db:seed:e2e -- --school-simulation`. Created sections 6B, 7A, 7B, 8A, 8B (6A already existed), 7 synthetic teachers, 30 non-billable students, 29 teacher assignments, 179 timetable slots, 30 draft assessments and 260 draft results. A rerun created nothing (idempotent). The timetable clash check found 0 clashes.

| Feature | UI path | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|
| Sections list loads | School setup → Academic structure → Sections | Open the list | Six sections with grade and capacity | Loads, but rows show only "A" or "B" with no grade. Capacities 30 and 120 are mixed. | **FAIL (Medium)** |
| Section rosters (six sections) | School setup → Students and families / Students | Open each section's roster | Correct students per section | Not checked in this run | NOT TESTED |
| Teacher-to-subject assignments | School tools → Schedule and workload → Teaching assignments | Open the view; count rows | 29 seeded assignments visible with teacher, class, subject and status | **PASS** for listing: 33 rows (29 seeded plus 4 pre-existing). Class shows bare "A"/"B" only (FAIL, Medium, F-SIM-2). The ended `E2E Admin Teacher` binding still shows 3 active rows (data issue). | **PASS** (labels FAIL) |
| Weekly timetable matrix (six sections) | School tools → Schedule and workload → Weekly timetable | Open the view; parse all rows | 179 seeded slots plus 1 pre-existing row = 180, six periods a day, Monday–Friday | **PASS** for coverage: 180 rows, 36 a day, 6 time slots 09:00–14:20, 0 teacher clashes. 18 rows per day per letter (3 grades × 6 periods). **FAIL** for labels: class shows only "A" or "B", so 6A/7A/8A and 6B/7B/8B cannot be told apart (F-SIM-2). Section-level clash check not possible from the UI. | **PASS** (coverage) / **FAIL** (labels, Medium–High) |
| Timetable clash prevention | Weekly timetable (existing rows) | Count teacher clashes per day and time | No teacher in two rooms at once | 0 teacher clashes across 180 rows. Creating a conflicting slot was not attempted (no new data). | **PASS** (existing data); attempt NOT TESTED |
| Class-wise draft results | School tools → Schedule and workload → Schedule list | Open the list 14–21 Nov | 30 seeded plus 3 demo drafts, each with class label and results | **PASS** for listing: 33 Assessment rows, labels show full names such as "Class 7A · Mathematics". Draft status. Results counts not opened. | **PASS** (listing) |
| Synthetic teacher sign-in and scoped views | Teacher sign-in | Sign in as `sim.maths.b` and `sim.english.a` | Each sees only assigned classes | Both sign-ins PASS. See the Teacher simulation walkthrough below. | **PASS** (2 of 7 accounts) |

**Data issues (reported, not changed):**
- Teacher bindings: 9 with active assignments. This includes the ended binding `3fe4304e` (E2E Admin Teacher), whose assignments remain `active`. Expected: 8.
- Stray pre-existing rows: draft section `376ebcee` (6A duplicate), empty active section `e5b628ad` (G6 B) and the `Demo attendance (10 students)` row `7ae87b84`. These predate the simulation and were left unchanged.
- Section 6A has 22 enrolled students, while the other five sections have 6 each. The brief's "about 120" was reduced to "about 60" as confirmed.

**Reproduction for the Sections FAIL:** Sign in as `e2e.orgadmin`, open School setup → Sections for E2E School One, and read the Class / section column. Each row shows only "A" or "B", so the grade is not shown.

**Session note:** During the run the browser lost its signed-in view. It recovered after a reload, and the backend health checks passed.

**Security note (2026-11-14):** During a sign-in retry, a page snapshot echoed the shared temporary test password into tool output. The password is not recorded here. Rotate the shared temporary test password if it was exposed outside this session.

**Class-wise timetable summary (Org Admin, Weekly timetable, 180 rows):** Monday–Friday, 36 rows a day, six periods at 09:00, 09:55, 10:50, 11:45, 12:40 and 13:35. Each section has 30 slots (6 a day). Five subjects: Mathematics 42, English 42, Science 36, Telugu 30 and Social Studies 30 rows. Teachers: Sim English A 21, Sim English B 21, Sim Maths B 21, Sim Science A 18, Sim Science B 18, Sim Telugu 30, Sim Social Studies 30, and MVP Teacher (Mathematics, Class A) 21. Teacher clashes: 0. Section-level verification is limited because the labels show only "A" or "B".

#### Teacher simulation walkthrough (2026-11-14, read-only)

| Feature / UI path | Steps | Expected | Actual | Status |
|---|---|---|---|---|
| Sign-in: `sim.maths.b` (Teacher 1) and `sim.english.a` (Teacher 2) | Sign in with the temporary test credentials, E2E School One | Both sign in with role Teacher | Both sign in. Teacher 2 needed one retry because the clipboard paste had not filled the password field. This was not a credential fault. | **PASS** |
| Teaching assignments (Teacher 1, Maths B) | Schedule and workload → Teaching assignments | Only Maths, Class B, assigned rows | 3 rows, all Sim Maths Teacher B, class "B", Mathematics, active | **PASS** (scope). Class label shows bare "B" (F-SIM-2) |
| Teaching assignments (Teacher 2, English A) | Same | Only English, Class A | 3 rows, all Sim English Teacher A, class "A", English, active | **PASS** (scope). Bare "A" (F-SIM-2) |
| Weekly timetable (Teacher 1) | Weekly timetable | Only this teacher's Maths periods | 21 rows, Mon–Fri, all Mathematics, this teacher. 09:00–13:25 with no overlaps. 6B, 7B and 8B cannot be told apart. | **PASS** (scope) / **FAIL** labels |
| Weekly timetable (Teacher 2) | Weekly timetable | Only this teacher's English periods | 21 rows, all English, this teacher. 09:00–14:20 with no overlaps. | **PASS** (scope) / **FAIL** labels |
| Attendance roster (Teacher 1) | School tools → Attendance | Registers only for Maths classes 6B, 7B, 8B | 3 registers, class "B", 6 students each (18). Status Not taken. Nothing submitted. | **PASS** |
| Attendance roster (Teacher 2) | Same | Registers only for English classes 6A, 7A, 8A | 3 registers, class "A": 6A 22 students, 7A 6, 8A 6. Status Not taken. Nothing submitted. | **PASS** |
| Assessments (Teacher 1) | School tools → Assessments | Maths drafts for own classes only | 3 Mathematics drafts for 6B, 7B and 8B, 6 results each. Notice: "Some school lists are not available to your role". | **PASS** (scope) |
| Assessments (Teacher 2) | Same | English drafts for own classes only | 6 drafts: Sim English for 6A, 7A and 8A (22/6/6 results). **Also** Demo profile drafts for Science and Mathematics for Class A (20 results each). These are outside this teacher's subject. | **FAIL (Medium)**: scope question, F-SIM-4. Not confirmed whether marks entry also allows these. |
| Overview (both) | Sign in; read home | Assigned work loads | "Some data could not be loaded" with Retry. Console 403 and 404 errors on Teacher pages. | **FAIL (Medium)**, F-SIM-3 |
| Admin-only tiles (both) | School tools | Restricted areas disabled with a reason | Students, Open school setup, Manage staff and Parents/guardians disabled with "not available with current permissions" | **PASS** |
| Marks entry (both) | Not opened | View only, no submit | Not tested in this run. No marks were entered or submitted. | **NOT TESTED** |

**Reproduction for F-SIM-2 (bare labels):** Sign in as Org Admin, open School tools → Schedule and workload → Weekly timetable, and read the CLASS column. Every row shows only "A" or "B", so 6A, 7A and 8A appear identical. The Schedule list shows full names such as "Class 7A", so the labels are inconsistent across views.

**Reproduction for F-SIM-3 (Overview errors):** Sign in as `sim.maths.b` or `sim.english.a` and open Overview. The page shows "Some data could not be loaded" and the console reports 403 and 404 errors.

**Reproduction for F-SIM-4 (assessment scope):** Sign in as `sim.english.a`, open School tools → Assessments, and check for Demo profile Science and Mathematics drafts for Class A. These are not English assessments for this teacher. Confirm whether marks entry is also open for them before treating this as a permission defect.

#### Daily attendance and Assessments label refactor (2026-11-14, Org Admin, browser)

Change (frontend only, `frontend/school-operations.js`): Assessments now shows "Class 7 / Section A" (was a bare letter), a status badge, and a Results entered column. Analysis → Attendance by class lists every section (zero-register classes included) with full labels, a "No register yet" rate, and counts from registers keyed by section.

| Feature / UI path | Actual | Status |
|---|---|---|
| School tools → Assessments and results | 37 rows. Class column shows "Class 7 / Section A" style labels, Draft badges, Results entered, Open button | **PASS** |
| Analysis → Summary → Attendance by class | 7 rows: 6/A (4 registers, 80%), then zero-register classes shown as "No register yet" for 6/B (listed twice), 7/A, 7/B, 8/A and 8/B | **PASS** (labels and zero-register display). **FAIL (Low)**: duplicate "Class 6 / Section B" row, caused by a stray empty active section `e5b628ad` (G6 B). Data issue, not a UI defect. |
| Analysis → Summary → Results by class | Still shows bare "A" and "B" | **FAIL (Medium)**: not in this slice; same label issue to fix next |

Remaining: the Results by class table still uses bare section letters, and the stray section `e5b628ad` needs cleanup by an owner decision. Nothing was published, and no marks or records were changed.

#### Assessment marks and edit (Org Admin, 2026-11-15)

Root cause of "no way to enter marks or edit": the owner template lacked `enter-results`, `edit` and `correct`. The permission catalogue ([operations.json](../contracts/operations.json)) also omitted `owner` from those operations, so `authorize()` denied them even after the DB grant. Fixed by migration [0105](../../database/migrations/0105_owner_assessment_results.sql) and the catalogue `roles` entries. The backend must be restarted to load the catalogue. Frontend: the detail status line was written to an undeclared variable; an **Edit assessment** dialog was added for drafts.

Evidence on E2E School One, draft "Browser check - Assessment UX" (Class 6 / Section A, Mathematics, out of 20):

| Feature / UI path | Manual steps | Expected | Actual | Status |
|---|---|---|---|---|
| School tools → Assessments → open draft → marks grid | Open the draft | Roster with mark and grade inputs, paginated | 22 rows, 10 per page, grade dropdowns, Save results | **PASS** |
| Enter mark and save | Enter 15 for one student, click Save results | "Results saved."; value persists after reload | "Results saved."; 15.00 after reload; list shows 1 result entered | **PASS** |
| Edit assessment (draft) | Open Edit assessment, change title, save, revert | "Assessment updated."; heading changes | Title updated, then reverted to the original | **PASS** |
| Roster identity | Open the marks grid and read names | Each student distinguishable | "Demo Arun West (S1-DEMO20-04)" and "(S1-DEMO20-14)"; read-only results use the same label | **PASS** (fixed: roster returns `local_reference`) |
| Owner review of own results | Review results entered by the same user | Four-eyes rule | Blocked by design: a different staff member must review | **NOT TESTED** (needs second staff account) |

Follow-up fixes verified in the same session:

| Feature / UI path | Manual steps | Expected | Actual | Status |
|---|---|---|---|---|
| Create assessment → empty submit | Clear Section and submit | Message names the missing field; no record created | "Before creating the assessment, choose: Section, Subject (or tick Whole class test). Exam period and title are optional." Dialog stays open | **PASS** |
| Exam period | Leave Exam period empty | Optional, not blocked | Optional; UI-only, shown in the title. Not stored by the API | **PASS** (storage is a pending product decision) |
| Attendance → daily table → Actions column | Open 2026-11-15 class table | Actions visible without horizontal scroll | Table `scrollWidth` 721 = `clientWidth` 721; Actions visible | **PASS** |

Still not verified: the header Create assessment dialog flow after the empty-submit check, and a transient "Try again"/ERR_ABORTED on reload after a backend restart (unconfirmed). The Teacher `sim.english.a` live check remains **BLOCKED** by HTTP 429 and was not retried.

## Teacher

Evidence: STATUS **Final MVP Verification**, 2026-11-11, and timetable verification. Later smoke PASS uses isolated fixtures, not configured-account manual writes.

| ID / what the user can do | Where | Manual steps | Expected result | Current status |
|---|---|---|---|---|
| T1 See assigned classes/subjects | School home / Schedule and workload → Teaching assignments | Sign in; open assigned school and Mathematics assignment. | Only current assigned class/subject visible. | **Verified** for existing assignment; exact “My Classes” dashboard presentation needs checking. |
| T2 Read weekly timetable | Schedule and workload → Weekly timetable | Open existing Monday slot; reload; check class/subject/time. | Same assigned slot; no create/cancel controls. | **Partial** — Weekly timetable PASS (Monday 09:00–09:45, Class A, Mathematics, read-only; walkthrough 2026-11-14). Schedule list FAIL for 14–21 Nov (walkthrough F1). Separate daily view not tested. |
| T3 Mark/submit attendance | School home → Take attendance / Attendance | Choose assigned class/date; mark designated session; save/submit; reopen. | Correct roster and submitted marks persist. | **Verified** — 12 November Teacher save/submit/reload for Class A and matching Admin/Parent reads; see Test 1 evidence. |
| T4 Enter marks | Assessments and results | Open designated assigned exam; enter permitted mark or grade; save/reload. | Values persist for assigned pupils; no unauthorised publication. | **Verified** — 12 November Teacher created one assigned Mathematics draft, saved marks/grades and verified reload; no review/publish controls. See Test 2 evidence. |
| T5 View relevant students | Assigned class attendance/exam roster | Inspect assigned pupils and permitted fields; open supplied unrelated-record test link. | Relevant roster only; unrelated details denied. | **Partial** — 12 November assigned Teacher Class A roster includes both existing students once; private enrolment record denied. Full profile-field coverage remains untested. |
| T6 Read announcements | Teacher workspace; destination unconfirmed | Look for school/class updates; open designated notice if offered. | Correct school/class audience only. | **Not tested** — Parent notice delivery does not establish Teacher announcements. |
| T7 Stay out of finance/platform | Navigation and supplied restricted links | Check no finance/admin controls; open supplied finance/platform/other-school links. | No restricted data returned. | **Verified** for exercised boundaries. |

### Teacher browser walkthrough (2026-11-14, read-only)

Sign-in: `e2e.teacher.mvp01`, role Teacher, E2E School One. No records were created, submitted or changed. Reused the 12 November PASS evidence for attendance and marks.

| Feature / UI path | Manual steps | Expected result | Actual result | Status |
|---|---|---|---|---|
| Overview (home) | Sign in; read the home page; check quick actions. | Assigned work and today's items load. | "Some data could not be loaded" with Retry. Quick actions to attendance, assessments and timetable are present. Today shows "No active timetable slots" and "No register today" (14 Nov 2026). Console 404 and 403 on load. | **PARTIAL** — F4 |
| School tools → Schedule and workload → Teaching assignments | Open the view. | Only the assigned class/subject. | One active row: MVP Teacher, Class A, Mathematics, from 2026-11-10, no action. | **PASS** |
| Schedule and workload → Weekly timetable | Open the view. | Assigned slot; read-only. | Monday 09:00–09:45, Class A, Mathematics, MVP Teacher, active; no create/cancel controls. | **PASS** |
| Schedule and workload → Schedule list | Keep 14–21 Nov 2026; choose All classes; Show schedule. | Monday 16 Nov 09:00 Mathematics listed. | "No schedule items in this range." Same result with All classes. | **FAIL** — F1 |
| School tools → Attendance | Open the view; read 12 Nov register; open 14 Nov. | 12 Nov submitted register for Class A visible read-only; 14 Nov register or prerequisite state. | 12 Nov: Submitted, 2 present, 0 absent/late/leave, read-only "View". 14 Nov: "Not taken", 2 students, "Take attendance". Prerequisite text still says to add students and enrol them. | **PASS** (read) / **FAIL** copy — F2 |
| School tools → Assessments and results | Show assessments (no status filter). | Assigned assessments with status and result counts. | Two published Mathematics assessments for Class A (12 Nov, 2 results; 10 Nov, 1 result). "Create an assessment" control visible. Notice that some school lists are unavailable to the role. Not tested: creation (no duplicate drafts). | **PASS** (read); create not tested |
| School tools → Analysis | Open the view. | Assigned class or subject analysis, read-only. | Only "Analysis is current." No data, filters or explanation. | **FAIL** — F3 |
| School tools areas: Students, School setup, Manage staff, Parents/guardians | Check tiles. | Restricted tiles disabled with a reason. | Disabled with reasons; no restricted data shown. | **PASS** |
| Reload and navigation | Back to all work areas; switch views; re-read register. | Context and data persist; no stale errors. | Navigation works. A quick date change aborted one register request (ERR_ABORTED); the next request loaded. | **PASS** (one transient abort noted) |

**Teacher gaps and defects**

- **F1 (High): Schedule list is empty for a range that contains a timetabled slot.** Weekly timetable shows Monday 09:00 Mathematics; Schedule list for 14–21 Nov returns "No schedule items in this range", with and without the class filter. Repro: Teacher → School tools → Schedule and workload → Schedule list → From 2026-11-14, To 2026-11-21, All classes → Show schedule. Probable cause: the list and the weekly view read different sources, or occurrences are not generated for this range. Not yet traced in code.
- **F2 (Low): misleading prerequisite text on Attendance.** The 14 Nov register shows two students but still displays "Complete prerequisite: Add students and enrol them in a class." Repro: Teacher → Attendance → Show registers for 2026-11-14.
- **F3 (Medium): Analysis is an empty screen.** It shows only "Analysis is current." with no content, so a Teacher cannot use it. Repro: Teacher → School tools → Analysis. Either provide the assigned-class view or hide the tile for this role.
- **F4 (Medium): unexplained load errors.** Overview shows "Some data could not be loaded" with Retry. Console shows 403 and 404 on Overview, Schedule, Attendance, Assessments and Analysis. Those URLs are not identified yet. The 403s are probably restricted lists the UI hides, but the 404 may be a missing route. Repro: sign in as the Teacher; open the browser console; load Overview. Next step: record request URLs with response tracing.
- **Not yet verified:** whether 14 Nov 2026 (a Saturday) is a non-teaching day. That would explain "No register today" and "No active timetable slots" on the Overview. Check on Monday 16 Nov.
- **Not tested:** T6 announcements and any Teacher-only roster drill-down beyond what the attendance view exposes.

### Smart timetable scheduling engine — Stage 1 (2026-11-14, fixture tests)

Scope: backend rule checks only. No migration, API route, permission, UI or data change. The engine is in [timetable-rules.mjs](../../backend/academics/timetable-rules.mjs) and is covered by [timetable-rules.test.mjs](../../tests/timetable-rules.test.mjs) (10 of 10 PASS, `node --test`). No browser run, because nothing user-facing changed.

**Already enforced by the database** (migration 0067 triggers, unchanged): a teacher or section cannot overlap active slots on the same weekday, including across sections within a school; a slot must reference an active assignment; slots are immutable apart from cancellation; school writes are serialised by a row lock.

**Added in Stage 1**

| Rule | Where | Test evidence | Status |
|---|---|---|---|
| Teacher cannot teach two sections at once | `findSlotConflicts` (`TEACHER_CONFLICT`) | Test "teacher double-booking" | PASS (fixture) |
| Two teachers cannot share one section at once | `findSlotConflicts` (`SECTION_CONFLICT`) | Test "two teachers in the same section" | PASS (fixture) |
| Different sections with different teachers may run together | `findSlotConflicts` | Test "different sections" | PASS (fixture) |
| Back-to-back lessons allowed | `slotsOverlap` (half-open ranges) | Test "back-to-back" | PASS (fixture) |
| Class 6A with 4 periods and 8B with 9 periods coexist | counts are not capped | Test "6A with 4 periods and 8B with 9" | PASS (fixture) |
| Cancelled slots and the edited slot are ignored | `findSlotConflicts` | Test "cancelled slots" | PASS (fixture) |
| Double period allowed when free, rejected when the second half is taken | longer candidate span | Test "double period" | PASS (fixture) |
| Malformed times rejected before conflict checks | `slotShapeErrors` | Test "malformed slot times" | PASS (fixture) |
| Weekly allocation shortage reported per section and subject | `weeklyShortages` | Test "impossible weekly allocation" | PASS (fixture) |
| Dry-run preview without writing | `previewTimetableSlot` (read-only, not exposed by any route) | Not exercised against a database | NOT TESTED |

**Not implemented (missing; Stage 2 or a later migration)**

- School bell times, period length per section, and breaks or lunch. Nothing stores them, so no break rule exists.
- Teacher availability, and check that a lesson fits it. No table exists.
- Subject weekly-period requirements. `weeklyShortages` takes them as input, but no table stores them.
- Rooms and laboratories, combined-section sessions, locked or approved periods, and teacher absence or substitution.
- A generator that proposes a full timetable. The only generator is the seed script.
- An API route or UI for dry-run preview. Adding one changes the API contract, so it needs a decision first.

**Known gaps and limitations**

- Concurrency: the cross-school teacher race is closed by Stage 2 (see below). The Stage 1 gap is no longer open.
- Existing stray data (duplicate section `376ebcee`, empty section `e5b628ad`, ended binding `3fe4304e` with active assignments) is not cleaned up.

### Scheduling Stage 2 — reliable preview and conflict safety (2026-11-14)

Scope: migration [0102](../../database/migrations/0102_teacher_timetable_cross_school_lock.sql), a read-only preview route, a create pre-check, and focused tests in [timetable-stage2.test.mjs](../../tests/timetable-stage2.test.mjs). Existing routes, permissions and existing timetable rows are unchanged.

**Guarantees now in place**

| Guarantee | Enforced by | Evidence | Status |
|---|---|---|---|
| Same section, two teachers, overlapping → rejected | 0067 guard (`23505`) and preview `SECTION_CONFLICT` | Test 1 | PASS (PGlite) |
| Same teacher, two sections, overlapping → rejected | 0067 guard and preview `TEACHER_CONFLICT` | Test 2 | PASS (PGlite) |
| Same teacher, two schools, simultaneous writes → only one succeeds | 0102 per-teacher `pg_advisory_xact_lock` taken after the school lock | Race test against PostgreSQL 16 (second writer blocks until the first commits; COMMIT → `23505`, ROLLBACK → success) | PASS (real PG16) |
| 6A with 4 periods and 8B with 9 periods → allowed | counts are not capped | Test 3 | PASS (PGlite) |
| Back-to-back double period allowed; overlap rejected | half-open ranges | Test 4 | PASS (PGlite) |
| Preview returns conflicts without writing | `timetablePreview` is read-only | Test 5 (row count unchanged) | PASS (PGlite) |
| Rejected write leaves the approved slot untouched | guard before insert | Test 6 | PASS (PGlite) |
| Preview HTTP route (`POST /timetable-slots/commands/preview`) | `timetablePreview` plus `http.mjs` dispatch | Not exercised at runtime | NOT TESTED |
| Pre-0102 race reproduces on the old guard | not reproduced | — | NOT TESTED |

**Commands run:** `node --test tests/timetable-stage2.test.mjs` (6 PASS, 1 race test PASS when `TIMETABLE_RACE_DATABASE_URL` points at a disposable migrated database). `npm run db:migrate` applied 0102 to the TEST database; read-only check confirmed the advisory lock is in the guard function.

**Limitations**

- Preview shortages need caller-supplied `requirements`. No subject-requirement table exists, so shortages are empty by default.
- Conflicts from preview return codes only, not slot ids, to avoid cross-school disclosure.
- No timetable generator, availability table, breaks, rooms, combined sessions, absence cover or Stage 2 UI. These remain for later stages.
- Stage 2 did not change existing timetable rows.

### Scheduling Stage 3 — automatic timetable generator (2026-11-14)

**Implemented**

- Pure planner [timetable-generator.mjs](../../backend/academics/timetable-generator.mjs): per-section weekdays, start time, period length, period count and breaks; teacher availability windows; weekly lessons per assignment with block size; most-constrained-first ordering; existing active slots are preserved and only the shortfall is placed; unallocated lessons carry a reason (`TEACHER_UNAVAILABLE`, `TEACHER_BUSY`, `SECTION_BUSY`, `NO_PERIOD_GRID`, `SECTION_NOT_CONFIGURED`); the digest is a SHA-256 of the plan.
- `POST /timetable-generation/commands/preview`: read-only. Sections and assignments must belong to the school.
- `POST /timetable-generation/commands/commit`: requires `Idempotency-Key`, `plan_digest`, school lock, recomputation, digest match, and rejects an invalid plan. Slots are inserted under the existing guard and audited.

**Tests and evidence**

| Check | Result |
|---|---|
| Planner unit tests ([timetable-generator.test.mjs](../../tests/timetable-generator.test.mjs)): 4 and 9 daily periods, shared teacher, teacher unavailable, double-period lab, lunch break, impossible requirement, preservation of existing lessons, digest determinism, config errors, conflict summary | 10 of 10 PASS |
| Preview on TEST, Organisation Admin, 6 simulation sections and 33 assignments, 3 lessons/week | PASS: 200, 3 unallocated `SECTION_BUSY`, nothing written |
| Commit on TEST with that invalid plan | PASS: 409 `PREREQUISITES_NOT_MET`, nothing written |
| Unauthenticated preview and commit | PASS: 401 |
| Preview route path | Found 405 on a path without `/commands/`. The route is `/commands/preview`, the same convention as `timetable-slots`. Not a defect. |
| Feasible Saturday fixture (6F 4 periods, 7G 6 periods with break, 8K 9 periods; 9 lessons incl. a 2-period Science block) through the live preview API | PASS: 200, `valid:true`, `status:FEASIBLE`, 9 of 9 placed, 0 unallocated, nothing written (fixture rows 0 before and after) |
| Planner regression: exact failing 6F/7G/8K fixture (previously 8 of 9, `TEACHER_BUSY`) | PASS in [timetable-generator.test.mjs](../../tests/timetable-generator.test.mjs). Bounded exact search after greedy; `SEARCH_LIMIT` is reported separately from proven `IMPOSSIBLE`. Three timetable test files: 28 PASS, 0 FAIL, 1 gated skipped. |
| Wrong digest on commit | PASS: 409 `CONFLICT`, no writes |
| Stale digest after the schedule changed | PASS: 409 `CONFLICT`, no writes |
| Invalid plan (period count 0) | PASS: preview `CONFIG_ERROR`, commit 422 `VALIDATION_FAILED`, no writes |
| Valid commit saves generated slots | PASS: 9 active slots written, one per lesson copy, audited |
| Same `Idempotency-Key` replayed | PASS: no duplicate slots (9 remain). The replayed body has the same content but different key order, because `jsonb` reorders keys; the stored receipt shows `created:9`, the same digest and 9 slots. A same key with a different body returns 409. |
| Section and Teacher overlaps | PASS: none in the saved slots |
| Two concurrent conflicting commits, different keys | PASS: exactly one 200; the other returned 503 (lock or busy), not 409 |
| Existing six-section simulation timetable unchanged | PASS: 180 rows, hash `ea8afd15…` before and after |
| Fixture cleanup | Partial. The 9 fixture slots are **cancelled, not deleted**: the 0067/0102 guard blocks DELETE and allows only cancellation. The 5 fixture assignments are ended, and the 3 sections (`STAGE3-FIXTURE 6F/7G/8K`) are set to `closed`. Records are kept as audit history. |

**Defect fixed in this stage:** the greedy planner placed 8 of 9 lessons and reported `TEACHER_BUSY` for a feasible Saturday fixture. It now runs a bounded exact search, with a node limit of 5000.

**Known limitations**

- The concurrent loser returns 503 (lock or busy), not 409. Only one commit succeeded, so the guarantee holds, but the status code is not the documented 409.
- The fixture slots remain as cancelled rows because the schema does not allow DELETE. Removing them would need a deliberate migration.
- The fixture sections are `closed`, not deleted, because sections can't be removed while referenced.

**Limitations**

- Generator configuration is request-scoped and is not persisted. There are no section grids on TEST, so the caller must send the same inputs for preview and commit.
- Assignment listing caps `limit` at 100.
- No UI. The visual matrix (choose class or teacher, see free periods, preview, adjust) is the next requirement.
- Per-slot audit timing for large commits is not measured.
- Search is bounded at 5000 nodes. Exhausting that budget reports `SEARCH_LIMIT`, not impossibility, and such a plan cannot be committed.
- Vite (port 5173) does not proxy POST `/api`; call the API on port 3000 directly.

### Saved configuration flow — isolated verification (2026-11-14)

The configured Organisation Admin login was already returning HTTP 429. All earlier browser contexts were closed, so no authenticated session could be reused; no new login attempt was made. The focused [saved-configuration test](../../tests/timetable-saved-configuration.test.mjs) instead used the existing isolated PGlite/HTTP authentication fixture, one login and the same session for every request. Its isolated section had a four-period Saturday grid, one valid Teacher assignment and two required weekly lessons. The test retired its slots by cancellation, ended the assignment and closed the section through supported status changes; it did not delete historical timetable rows.

| Check | Result and evidence |
|---|---|
| GET saved configuration | **PASS** — saved grid and weekly requirement reloaded. |
| Real saved-mode allocation | **PASS** — preview body contained only `school_id`; 2 of 2 lessons placed, 0 unallocated. |
| Preview makes no writes | **PASS** — timetable, command, audit and outbox row counts unchanged. |
| Correct-digest commit | **PASS** — 2 active slots persisted. |
| Wrong digest | **PASS** — HTTP 409, no writes. |
| Stale digest after saved setting change | **PASS** — updating the section break setting changed the digest; prior digest returned HTTP 409, no writes. |
| Same `Idempotency-Key` replay | **PASS** — same result, 2 active slots and 1 generation command remain. |
| Six-section simulation preservation | **PASS** — read-only `DATABASE_URL` snapshots on Railway TEST before and after showed 180 active slots with the same fingerprint; no Railway writes were made. |
| Live-browser saved-mode commit | **BLOCKED** — existing configured-account HTTP 429 and no reusable browser session. No rate-limit bypass or repeated login. |

The first focused run reproduced HTTP 503 when saving an existing section configuration: the update attempted to set `school_id`, which is intentionally absent from runtime UPDATE grants. The backend now updates only mutable columns. The final focused run passed: 1 test, 0 failures. This does not replace live-browser verification of the configured Organisation Admin account.

### Scheduling Stage 4 — Timetable Admin interface (2026-11-14)

Organisation Admin Schedule and workload → Weekly timetable now has a class/Teacher matrix, saved section and Teacher controls, weekly requirements, saved-mode Generate preview with an explicit Save, and a Move lesson form. The matrix uses Teacher binding IDs and full Class / Section labels, checks intersecting time ranges, and distinguishes Free, Break, Unavailable and Outside working hours. The move command validates the saved section grid and Teacher availability, cancels the old slot and inserts its replacement in one transaction under the existing conflict trigger; cancelled history remains.

| Check | Result and evidence |
|---|---|
| Saved section days, start, duration, periods and breaks; weekly requirements; Teacher availability | **PASS (isolated browser)** — saved through UI, reloaded from the database, then used for generation. UI break number 3 maps to stored zero-based index 2. |
| Matrix labels, stable Teacher ID and states | **PASS (isolated browser)** — Teacher selector value equals its binding ID; class grid showed Break; Teacher grid showed Unavailable and Outside working hours. Active slots only; code filters cancelled slots and inactive assignments. |
| Generate → Preview → Save | **PASS (isolated browser)** — 2 proposed lessons, 0 unallocated, FEASIBLE; preview displayed proposed cells and did not save; explicit Save created 2 active slots and reopened the timetable. A later 4-lesson requirement showed 1 proposed and 1 unallocated with its reason, and offered no Save button. |
| Manual move, conflicts, replay and history | **PASS (isolated HTTP integration and browser)** — one move produced a new slot and cancelled history; replay returned the same replacement; an overlapping destination returned 409 and rolled back cancellation. An unavailable Teacher period returned 409 and a saved break returned 422 without changing active slots. Browser moved a saved lesson to another working period. |
| Focused tests | **PASS** — `node --test tests/timetable-saved-configuration.test.mjs`: 2/2; `node --test tests/browser/timetable-admin.test.mjs`: 1/1. One authenticated session was used per fixture, with no configured-account login retry. |
| Existing six-section simulation | **PASS for preservation by this change** — no Railway writes were made. Read-only `DATABASE_URL` check confirmed Railway TEST still has 180 active E2E School One slots. |
| Configured Organisation Admin live browser | **BLOCKED** — the earlier HTTP 429 remained; no reusable session and no login retry. Isolated authenticated browser verification passed. |

The browser fixture cancelled its active generated slots through the API, ended its assignment through the API and closed its section through the normal status update. Historical slot rows were retained. No migration or production database action was needed.

### Teacher access and Parent fee reconciliation (2026-11-15)

Railway `DATABASE_URL` in `.env.runtime` was confirmed as TEST before work. No Railway school or simulation record was changed. One configured Teacher login succeeded (HTTP 200, basic assurance); the same session supplied the following read results. No rate-limited Organisation Admin login was retried.

| Check | Result and evidence |
|---|---|
| Exact Teacher Overview failure | **FAIL reproduced, fixed** — `/api/v1/tenants/dea14a03-542d-4669-82a6-25360aea9c47/teacher-candidates?schoolId=9bd04ea6-f981-419c-964d-d23fb81b88c8` returned 404. The other observed Overview reads (assignments, attendance, timetable, assessments and access context) returned 200. The dashboard now requests candidates only after the assignments owner confirms school-wide scope. |
| Teacher Overview after fix | **PASS (isolated browser)** — one authenticated Teacher session, no 403/404 responses or page errors and no candidate request. The earlier unspecified 403 URL was not captured and did not recur in this focused check. |
| Teacher assessment scope | **PASS (isolated HTTP)** — assigned English assessment listed/viewed; Mathematics in the same class, English in another class, and a class-level record returned 404 on view/edit; Mathematics and other-class creates returned 404. No new Teacher permission. |
| Ended membership / misleading assignments | **PASS (isolated HTTP)** — after ending the fixture membership, Teacher assessment access stopped; Admin list reported effective `ended` and stored `active` for its assignment. The historical row remains available for an authorised End command. Slot create and generator preview with that assignment returned 404; timetable configuration and move now enforce current Teacher eligibility. |
| Development access bypass | **PASS** — configured `MYSCHOOL_DEV_RELAX_ACCESS` is unset and isolated acceptance fixture asserted `devAccessRelaxed() === false`. The Family portal test switch is distinct from this authorisation bypass. |
| MFA conflict | **Not a current login blocker** — configured Teacher password login returned 200 at `basic`; staff account issuance accepts basic in current backend and migration 0084. Password reset has a separate MFA/strong rule. No authentication change was made. |
| Parent fee statement/receipt discrepancy | **PARTIAL, explained by TEST scope** — existing Family UI exposes fees only for `familyFeeStudentId` from `/config.json`; that value exists only with `MYSCHOOL_TEST_PARENT_FEES=1`. The finance owner additionally requires the configured Parent and child, confirmed guardian link, TEST DB marker, grants and no deny. With the TEST exception disabled, fee statement and receipt fall through to staff finance authority and a normal Parent receives 404. Earlier Ananya statement/receipt PASS remains valid only for this narrow TEST path; no general Parent fee access was verified or added. |
| Timetable regression and preservation | **PASS** — focused saved-configuration and move integration tests 2/2 plus isolated Stage 4 browser 1/1 after these access changes. Existing 180 active simulation slots were previously verified, and this run made no Railway writes. |

Focused command results: `node --test tests/browser/teacher-overview-security.test.mjs` 1 PASS, 0 FAIL; `node --test tests/timetable-saved-configuration.test.mjs tests/browser/timetable-admin.test.mjs` 3 PASS, 0 FAIL. Isolated fixture records were retired by status changes; no historical timetable row was deleted.

### Parent finance normal access (2026-11-15)

The existing `fee-statements/{student}` and `fee-payments/{receipt}` owners now use the live guardian child projection for family reads. It rechecks the verified active link, account binding, purpose grant, school-scoped portal permission and tenant on each read. The one-child TEST fee exception and selector are removed. The existing Family portal routes are available under their authenticated owners without the development route switch. Finance write owners still require staff authority; no new payment or charge records were created on Railway TEST.

| Check | Result and evidence |
|---|---|
| Linked child statement and dues | **PASS (isolated API/browser)** — one Parent session, USD 100.00 assigned, USD 40.00 paid and USD 60.00 outstanding; Family card displayed the same totals with both TEST switches off. |
| Linked child receipt | **PASS (isolated API/browser)** — existing receipt owner returned USD 40.00 and its USD 40.00 allocation; Family displayed the receipt. Staff reference and note were null in the family response. |
| Unlinked child, school and tenant boundaries | **PASS (isolated API)** — same-school unrelated child’s statement/receipt, another school’s child’s statement/receipt and cross-tenant statement returned 404. |
| Finance mutations | **PASS (isolated API)** — Parent record payment, cancel charge and reverse receipt returned 404 with valid command envelopes; charge and payment row counts stayed unchanged. No finance write control appears in Family. |
| Access loss | **PASS (isolated API/browser)** — supported guardian-purpose grant revocation made the same statement and receipt return 404; refreshing Family removed the child. The underlying child SQL source also requires the link itself to remain active and in date. Direct link-status mutation was correctly rejected by its reviewed-owner guard and was not used as acceptance evidence. |
| Authorisation switches | **PASS (isolated)** — `MYSCHOOL_TEST_PARENT_FEES=0`, `MYSCHOOL_DEV_FAMILY_PORTAL=0`, and `devAccessRelaxed() === false`; normal signed Parent reads still passed. |
| Existing Railway TEST amounts | **PASS (read-only)** — database TEST marker confirmed; tenant-scoped query found the configured child’s two open charges totalling 24,000.00 and one recorded payment of 1,000.00. No Railway business write occurred. |
| Configured Parent live browser | **BLOCKED (stale local process)** — standard local web server still emitted the old TEST fee selector after code edits. Windows process inspection was denied, so it was not stopped or treated as a new-code verification. An isolated authenticated Parent browser passed instead. |

Focused run: `node --test tests/portal-http.test.mjs tests/browser/family-overview.test.mjs tests/browser/parent-finance.test.mjs` — **5 PASS, 0 FAIL**. The focused portal history and purpose-owner regressions passed **2/2** after their isolated fixtures were given the current complete access profile and read-only school/enrolment grants; the closed combined child-overview expectation was corrected. Historical one-child TEST-only Parent fee evidence above remains a record of the old implementation, superseded for the new code by this isolated normal-access check.

### Teacher assessment scope — English-only teacher (2026-11-14)

Reported symptom: teacher `sim.english.a` (English only) saw Mathematics and Science draft assessments. Root cause, confirmed by read-only TEST queries: those drafts are class-level records with `subject_id` NULL. The list filter allowed any NULL-subject record in an assigned section, and `requireTeacherAssignment` treated a NULL subject as a wildcard. Fixed in [assessments.mjs](../../backend/academics/assessments.mjs) (list filter now matches the subject strictly) and [teacher-access.mjs](../../backend/academics/teacher-access.mjs) (class-level records are denied to teacher-scoped callers). Organisation Admin is unchanged because the admin bypass returns before the teacher check.

| Check | Result and evidence |
|---|---|
| English-only teacher, English record in assigned section (view) | **PASS (stub test)** — permitted, returns the binding. |
| English-only teacher, Mathematics in same section | **PASS (stub test)** — denied, 404. |
| English-only teacher, class-level (NULL subject) record, view and edit | **PASS (stub test)** — denied, 404. |
| English-only teacher, English in unrelated section | **PASS (stub test)** — denied, 404. |
| Create without subject | **PASS (stub test)** — still 422 `VALIDATION_FAILED`. |
| List visibility on TEST (read-only) | **PASS (DB query)** — the English-only binding is assigned only English; section A has one English record, and no class-level record matches. |
| Cross-school access | **Not tested** — the stub test does not cover it. Denial follows from the school predicate, which was not changed. |
| Live API or browser as `sim.english.a` | **BLOCKED** — no valid session reused; the teacher account was not retried. |
| Ended staff binding with active assignments | **Defect (data hygiene), not reachable** — ended membership `b3510316` keeps active assignments; login is blocked and `activeTeacherBinding` returns null, so no bypass was found in code. Not fixed here. |

Product decision: teachers can no longer see or act on class-level (no-subject) assessments. Admin-created class-level records remain visible to Organisation Admin. Confirm this is the intended rule.

Focused regression: [teacher-assessment-scope.test.mjs](../../tests/teacher-assessment-scope.test.mjs), 5 tests, 5 pass. It uses a stubbed DB client, so it checks the gate logic rather than live SQL.

### Class attendance UX (Org Admin, 2026-11-15)

Reported symptom: "Take attendance" opens a class but there is no way to mark students.

| Feature | UI path | Manual steps | Expected | Actual | Result |
|---|---|---|---|---|---|
| Class attendance overview | School tools → Attendance → class table | Sign in as Org Admin on School One, open Attendance | Class rows load with status | Rows load (A, Open, 6 unmarked) | **PASS** |
| Register view for Org Admin | Attendance → Continue attendance for A | Open the 6A register | Explains why marking is unavailable; students visible | Shows "🔒 View only. You can see this register but your role cannot mark it." Six students listed as Unmarked, read-only. Add students and Manage enrolments links shown. | **PASS (UX fixed)** |
| Mark permissions (Org Admin) | Attendance → register | Open the 6A register after migration 0104 | Mark, Save and Submit controls shown | Migration 0104 grants `attendance_sessions.{list,view,create,edit,generate,mark,submit,lock,correct,cancel}` to the `owner` template on School One. The backend restart was needed for `/health/ready`. The register now shows the Present/Absent/Late selects, "Save attendance" and "Submit register". | **PASS** |
| Save attendance (Org Admin) | Attendance → register → Save attendance | Set Sim Dev River to Present; click Save attendance; reload; reopen 6A | Mark persists; totals show Present 1 | **Before fix:** Save did nothing because the status selects were `required`, so five unmarked students blocked the form silently. **Fix:** [school-attendance.js](../../frontend/school-attendance.js) makes selects optional, saves only students with a chosen status, and explains when none is chosen. **After fix:** "Attendance saved successfully"; after reload River = Present and Unmarked = 5. | **PASS (after fix)** |
| Class labels | Attendance overview and register | Read class names | Full "Class 6 / Section A" labels | Overview, register heading and picker show "Class 6 / Section A" and "Class 6 / Section B" | **PASS (gap fixed)** |
| Overview action icons | Attendance → Daily attendance by class | Inspect the Actions column | Icon-only action with accessible label | "Continue register" and "Take attendance" are icon-only buttons with aria-labels. The Actions column sits beyond the visible width at this viewport and needs horizontal scrolling. | **PASS (icons); FAIL (column visibility)** |
| Take attendance | Attendance → Class 6 / Section A → Take attendance | Start the 2026-11-15 register | Register opens with students | Register created; 22 students listed | **PASS** |
| Select all present | Register → ✔️ Select all present | Click once | Every student set to Present | All 22 set to Present before the save below | **PASS** |
| Mark one absent and save | Register → E2E Test Student Two → ❌ Absent → 💾 Save attendance | Mark one student absent, save, reload, reopen | Status persists; totals Present 21 / Absent 1 | "Attendance saved successfully." After reload the overview shows Class 6 / Section A with Present 21, Absent 1, Unmarked 0, status Open. Register was not submitted. | **PASS** |

Root cause of the original symptom: the register renders the mark form only when `allowed_actions.mark` is true. The `owner` template lacked the attendance mark, submit and correct grants. Migration [0104](../../database/migrations/0104_owner_attendance_operations.sql) grants them, approved by the user on 2026-11-15. The stale "Complete prerequisite" note was also hidden in [school-attendance.js](../../frontend/school-attendance.js).

Verification: the first check as `e2e.orgadmin` on School One was read-only. The later write check (River, 6A register) is in the table above. The frontend was restarted on 5173 because the static route table in `frontend/server.mjs` was stale; `timetable-admin.js` now returns 200.

### Assessment creation (Org Admin, 2026-11-15)

Reported symptom: "assessments creation not working". Root cause: the Section and Subject selects were `required` with no default. Submitting with them empty was blocked by the browser before any request was sent, so nothing happened.

| Feature | UI path | Manual steps | Expected | Actual | Result |
|---|---|---|---|---|---|
| Create assessment: empty submit | School tools → Assessments and results → Create an assessment → Create assessment | Click Create assessment with nothing chosen | A visible message names the missing fields | "Before creating the assessment, choose: Section, Subject (or tick Whole class test)." | **PASS (after fix)** |
| Section picker labels | Create an assessment → Section | Open the Section list | Full class labels, one entry per section, active year only, no closed fixtures | Before: "Section B" repeated and "STAGE3-FIXTURE" entries. After: Class 6 / Section A, Class 6 / Section B, Class 7 / Section A, Class 7 / Section B, Class 8 / Section A, Class 8 / Section B. | **PASS (after fix)** |
| Create assessment: valid record | Create an assessment → Section Class 6 / Section A, Subject Mathematics, Exam period Unit test, title "Browser check - Assessment UX", Date 2026-11-20, Maximum mark 20 → Create assessment | Submit once; reload; open Assessments and results | "Assessment created." and the record is listed once | "Assessment created." After reload the title appears exactly once. | **PASS** |

Changes: [school-operations.js](../../frontend/school-operations.js). The section picker shows class labels from `references()`, offers only active or draft sections in the latest active academic year, and omits closed sections. The form uses `novalidate`, so the app's own message shows instead of the browser's silent block. The create API was not changed. Test record created: "Browser check - Assessment UX" (Class 6 / Section A, Mathematics, 2026-11-20). It was not deleted; keep it or retire it through the normal cancel flow.

Open gap (not fixed in this round): the Exam period select is not named in the empty-submit message, and it is not confirmed whether Exam period is required by the API.

## Parent

Evidence: STATUS **Complete Parent Linking**, **Finish Fees MVP**, **Complete Notifications MVP** and **Final MVP Verification**, 2026-11-11.

| ID / what the user can do | Where | Manual steps | Expected result | Current status |
|---|---|---|---|---|
| F1 See linked children with one login | Family | Sign in once; inspect children; switch between them. | Linked children only; child details remain separate. | **Partial** — normal Admin confirmation and linked-child visibility passed on 24 November. Full two-child switching under that path remains open. |
| F2 Read attendance | Family → child → Attendance | Open Ananya's history; check known date/status; reload. | Correct child's submitted attendance visible. | **Verified** for Ananya, including new 12 November Present entry and reload; second-child/empty-history manual cases not tested. |
| F3 Read published marks | Family → child → Results | Open known Teacher MVP Mathematics result; check values; in designated draft scenario compare before/after publication. | Published values correct; drafts and unrelated children hidden. | **Verified** — 12 November Parent draft exclusion and published 90/100, grade A for Ananya verified, including reload; see Test 2 evidence. Grade-only/correction variants remain untested. |
| F4 Read fees/payments/receipts | Family → child → View fees and payments → View receipt | Open Ananya's statement and receipt R-00000001; reload; compare amounts. | INR 12,000 assigned / 1,000 paid / 11,000 outstanding; INR 1,000 receipt; no financial writes. | **PASS (normal-access isolated API/browser, 15 Nov)** for linked-child statement/receipt, scope, writes and revocation; configured Ananya browser recheck awaits standard local service reload. Earlier Ananya browser PASS was under the retired one-child TEST exception. |
| F5 Read notices | Family → School notices | Find existing Parent portal update; read and reload. | Exact title/message once; Parent cannot publish. | **Verified** for this portal notice; email/SMS/push/read acknowledgements not tested. |
| F6 Read/download reports | Family; separate report destination unconfirmed | Look for child report/download; if offered check child/school/period. | Linked child's published report only. | **Not tested** — result visibility does not prove report/download support. |
| F7 Remain read-only/child-scoped | Family and supplied restricted links | Check no staff/setup/payment-write controls; open supplied unrelated-child/staff links. | No administrative or unrelated information. | **Verified** for recorded school/tenant/child/financial-write boundaries. |
| F8 Pay online | No MVP gateway | Check statement information; do not enter card/bank details. | No promise of online collection. | **Unavailable** — later integration, outside fixed MVP. |

## Cross-role workflows

Run only when manual testing is requested. Sign out at every role handover. Read checks can reuse existing data; write coverage needs designated records.

| ID / workflow | UI and manual sequence | Expected result | Current status / remaining coverage |
|---|---|---|---|
| X1 Platform → school → Teacher | Platform New organisation → profile/plan → new Org Admin login → School setup → staff login/role → assignment → Teacher timetable. | Isolated organisation/school; Teacher assigned schedule only. | **Partial** — platform-to-school and existing Teacher timetable verified separately; connected new-school-to-Teacher pass missing. |
| X2 Admissions → enrolment → Parent | Org Admin Students → register → Enrolments → year/class/section → Guardians/Guardian links → Parent Family. | Correct active placement; linked Parent sees child. | **Partial** — Test 3 blocked: no existing E2E School One student lacks an active placement and no draft/approved enrolment exists. Current rosters pass; new approval/activation, admission-to-family, Parent account creation and transfer/withdrawal remain untested. Public enquiry/application/offer UI not identified: that wider admissions journey is **Unavailable** as a documented manual path. |
| X3 Attendance → Parent | Teacher Take attendance → class/date → mark/save/submit → Admin Attendance → Parent child Attendance. | Same submitted date/status for permitted viewers only. | **Verified** — 12 November Teacher save/submit → Admin same-record read → Parent matching date/status, with access denials. Correction, absent and empty variants remain untested. |
| X4 Marks → publication → Parent | Admin Assessments → Teacher marks/save → Admin review/publish where authorised → Parent Results. | Assigned marks persist; Parent sees only published values. | **Verified** — 12 November Teacher create/save → Parent draft exclusion → Admin review/publish → Parent correct mark/grade and reload; unauthorised reads denied. Grade-only/correction variants remain untested. |
| X5 Fees → receipt → Parent dues | Admin Fees and dues → mapping → Payments and receipts → record once → Parent statement/receipt. | One charge/payment; matching receipt/balance; Parent read-only. | **Partial** — Test 4 Section A mapping/charge and the earlier Ananya payment/receipt checked; wider families/children, payment variants and general Parent authority unverified. |
| X6 Notice → intended Parent | Admin student detail → Send notice to parents → Parent Family → School notices → reload. | Exact notice once for intended audience; unrelated families excluded. | **Verified** for student-specific portal notice. General announcements/reminders/external delivery untested. |
| X7 Access loss/restoration | Designated Platform suspend/reactivate or disable/enable admin → affected user reopens school. | Private access stops promptly and returns only after restoration. | **Partial** — organisation/admin lifecycle verified; Teacher assignment removal, Parent expiry/revocation and full context/draft-clearing UI checks missing. Rollback/service evidence is not manual UI acceptance. |

## Recommended next five manual tests

Coverage prioritisation reviewed 2026-11-14; **Tests 1, 2, 4 and 5 PASS; Test 3 FAIL / BLOCKED**. Existing roster/duplicate/access checks in Test 3 passed, but approval/activation were not exercised. Do not provision test data as part of Test 3. Use existing configured accounts and designated synthetic records; sign out between roles. If a required record, button or authorised reviewer is absent, record a blocker rather than creating access or bypassing review.

### What is untested versus missing

| Classification | Open items | Action |
|---|---|---|
| Existing UI, manual coverage incomplete | S2/S5/S6 sessions/usability/context; P9 summary; O2–O8 setup, assignments, staff, students/enrolment; O11–O13 attendance, exams, fees; O16 reports; T3–T5 attendance, marks, roster. Includes the confirmed staff-reset form in O6, not every nonteacher workflow. | Test the existing controls; source presence is not a PASS. Prioritise the five daily-operation tests below. |
| Working slice, wider workflow incomplete | O10/F1 TEST-only linking; F3 publication transition; F4 TEST-only child fees; X1–X5/X7 connected handovers/access changes. | Keep narrow recorded evidence; verify missing handovers and distinguish access prerequisites from defects. |
| UI or delivery support unconfirmed | O9 Parent-account creation; T6 Teacher announcements; F6 Parent reports; P10 arbitrary permission editing; X2 public enquiries/applications/offers. Also separate daily timetable, permanent organisation closure, bulk/automatic reminders and external notification delivery. | Treat as functionality-discovery gaps, not implemented-but-untested claims. Missing menu/code evidence does not prove the whole feature is absent. |
| Confirmed unavailable in fixed MVP | F8 online payment collection. General Parent linking/financial access beyond the configured TEST exceptions is not established as a delivered flow. | Online collection is deferred functionality, not a failed manual test. Broader Parent support needs a separate implementation/access decision; do not enable it during testing. |

Priority order favours daily attendance, published marks, class placement, correct charging and usable reports. Platform onboarding and the specific portal notice already have stronger evidence; speculative screens and deferred integrations are not among these five.

### 1. Teacher attendance reaches the Parent (T3 / O11 / X3)

- **Roles:** Teacher → Organisation Admin → linked Parent.
- **UI:** Teacher: E2E School One → School tools → Attendance (or Take attendance). Admin: same school → School tools → Attendance. Parent: Family → designated child → Attendance.
- **Steps:** On a designated unsubmitted class/date, Teacher opens Take attendance or Continue; checks roster; marks every pupil, including the designated child's agreed Present/Absent value; clicks Save attendance, then Submit register. Reload and reopen that date. Sign out; Admin checks the same register. Sign out; Parent opens that child's history.
- **Expected:** Saved status survives reload; register is submitted; child/date/status match across all three roles; Parent sees no classmates' private details. An already submitted register is read-only for this test, not an excuse to change it.


#### Test 1 result — PASS (2026-11-12)

Focused live browser journey using the configured Teacher, Organisation Admin and Parent accounts at the standard local application, E2E School One, Class 6 / Section A. Ananya was the child compared across roles. No broad suites were run.

| Check | Result and evidence |
|---|---|
| Existing-record reuse / duplicate avoidance | PASS — inspected the 10 November submitted register (Ananya Present, version 3); its Save/Submit actions were correctly unavailable. Today's class had no register. Created exactly one daily register for 12 November to exercise save/submit, leaving the older record unchanged. |
| Teacher save, submit and reload | PASS — normal UI generation returned 201, Save attendance returned 200, Submit register returned 200. Reload/reopen showed Submitted, version 3, Ananya Present. Submission requires the complete two-pupil roster, so existing synthetic E2E Test Student Two was also marked Present. Save/Submit controls were then unavailable. |
| Organisation Admin | PASS — normal sign-in and Attendance → View for Class A opened the identical register, date 2026-11-12, version 3, Ananya Present. Same record identity was compared in memory, not copied into docs. No Admin write performed. |
| Linked Parent | PASS — Family → Ananya → View attendance history showed 2026-11-12 / present, retained after reload. Existing linked-child identity matched the Teacher roster. The portal returned only date/status, not the staff roster. |
| Unauthorised access | PASS — signed-out read of that exact register returned 401; linked Parent's direct full-register read returned 404. Existing unrelated-organisation Admin had no target-organisation membership; same-register and Ananya attendance-history reads both returned 404. Opening the target school's attendance URL showed “No current access to this organisation” and no attendance table. No access grants were changed. |
| Final preservation / cleanup | PASS — final Teacher read found exactly one daily Class A register for 12 November; school register count increased from one to two. Older register retained submitted status/version 3. All role sessions signed out; browser closed. Standard local services remain running. No account resets, role/permission/configuration changes, code changes, database commands or unrelated business writes. Ordinary session/audit effects and this single register/its two marks are the only intended writes. |

No genuine application blocker was found; no fix required. This PASS covers the requested Present/save/submit/read/access-boundary journey, not corrections, absence variants, every unauthorised role or the remaining four tests.

### 2. Teacher marks remain private until Admin publication (T4 / O12 / F3 / X4)

- **Roles:** Teacher (marks author) → Parent (before publication) → Organisation Admin (distinct authorised reviewer/publisher) → Parent (after publication).
- **UI:** School tools → Assessments and results → designated draft assessment. Parent: Family → designated child → Results.
- **Steps:** Teacher opens an existing assigned draft exam, enters the agreed valid mark for the designated child, clicks Save results and reloads. Parent checks that result is absent. Admin opens the same exam, clicks Mark as reviewed, then Publish results to families if offered. Parent reloads Results.
- **Expected:** Mark persists; draft is hidden from Parent; published child/subject/value match; Teacher has no unauthorised publish control. If Admin cannot review/publish, record the exact blocked stage; do not add a reviewer or change roles.

#### Test 2 result — PASS (2026-11-12)

Focused live browser journey in E2E School One, Class 6 / Section A, Mathematics, using the configured Teacher, linked Parent and Organisation Admin. Reused the running standard local stack. No broad audits or test suites were run.

| Check | Result and evidence |
|---|---|
| Suitable draft / duplicate avoidance | PASS — Teacher's existing assigned assessment was already published; no suitable draft existed. Created exactly one new **Manual Test 2 Mathematics 2026-11-12**, dated 12 November, maximum 100. Normal Create assessment returned 201. Existing Teacher MVP assessment was preserved. |
| Teacher saves marks and grade | PASS — Save results returned 200. Draft version 2 survived reload with Ananya 90.00/100.00, grade A (staff GPA 4). Review requires the full roster, so existing synthetic E2E Test Student Two received 80.00/100.00, grade B. Teacher's review/publish controls were absent and both allowed actions false. |
| Parent cannot see draft | PASS — before review/publication, Family → Ananya → View published results excluded the exact new title; the generated-client published-results response also excluded it. Parent direct full-assessment read returned 404. |
| Admin reviews and publishes | PASS — a separate configured Organisation Admin opened the same draft and checked both rows. Mark as reviewed returned 200; Publish results to families returned 200. Reload/reopen retained Published, version 4, and unchanged marks/grades. |
| Parent sees correct published result | PASS — normal Parent sign-in → Family → Ananya → View published results showed exactly one matching row: 2026-11-12, Mathematics, test title, 90.00 / 100.00, A. Same values remained after reload. Parent still received 404 for the full staff assessment. |
| Unauthorised readers | PASS — anonymous reads of the published assessment and child's published-results projection both returned 401. Existing unrelated-organisation Admin had one membership outside the target organisation; same-assessment and Ananya result-projection reads returned 404. Its direct child-results URL showed no current access and no results table. No new accounts, roles or permissions used. |
| Final preservation / cleanup | PASS — final authorised read found exactly one matching assessment, Published version 4; pre-existing Teacher assessment retained its version/status. No duplicate assessment, result correction or attendance/finance/link changes. Parent result table cleared on sign-out; all role sessions signed out and browser closed. Existing local services remain running. |

No genuine application blocker was found and no code fix was required. Business writes were limited to this one assessment, its two roster results, review and publication, plus ordinary session/audit effects. No database commands, migrations, permission changes, account resets or configuration changes. This PASS does not cover grade-only results, corrections, every unauthorised role or tests 3–5.

### 3. Enrolment puts a student in the right class (O8 / X2)

- **Roles:** Organisation Admin as draft author → a different existing Organisation Admin with enrolment-approval authority → authorised Organisation Admin applying placement → assigned Teacher for roster check.
- **UI:** School setup → Enrolments → Create enrolment / designated draft → Enrolment lifecycle. Teacher: School tools → Attendance → target class.
- **Steps:** Using an existing designated student needing placement, select its school, active academic year, programme and section; enter the agreed Effective from date and Billable setting; save the draft. Different authorised Admin opens it, enters reason and selects Approve enrolment. Authorised Admin selects Apply enrolment with reason. Reload; Teacher opens the target class roster without starting/submitting a register.
- **Expected:** One active placement in the intended class/year; student appears in that roster, not an unrelated class. If no distinct authorised approver exists, stop at that prerequisite. This test does not claim to cover public admissions or Parent-account creation.

#### Test 3 result — FAIL / BLOCKED (2026-11-12)

**Blocker:** there is no suitable existing E2E School One student without an active placement. Do not end a working placement, use another school's student, or create a duplicate student/enrolment to force a PASS. No application defect was established and no fix was made.

| Requested check | Result and evidence |
|---|---|
| Select existing student without active placement | FAIL / BLOCKED — configured Organisation Admin's complete school-filtered lists contain two students and three enrolments, with no further pages. Ananya has one active Section A placement from 2026-09-30, version 1. E2E Test Student Two has one active Section A placement from 2026-11-10, version 3, despite its student record still being labelled Prospect. A Prospect label is not evidence of no placement. The third enrolment is historical and ended. |
| Approve and activate enrolment | NOT TESTED — no eligible student and no draft or approved enrolment exist. School setup → Enrolments visibly contains two Active rows and one Ended row. No Create, Approve, Apply or End command was sent; no independent-review or permission requirement was bypassed. |
| Organisation Admin class roster | PASS for existing placements only — School tools → Payments and receipts → Students → Class / section A → Show students lists E2E Test Student Two and Ananya once each in A. No statement, payment, charge or report-output action was used. This is not proof of a new activation. |
| Assigned Teacher roster | PASS for existing placements only — normal Teacher sign-in → E2E School One → School tools → Attendance → View Class A's existing 12 November submitted register shows both students once. Existing active Mathematics teaching assignment matches the enrolments' exact section; assignment scope is teacher. No register was generated, marked or submitted in this test. |
| Duplicate active placements | PASS for current data — complete school enrolment list has exactly one active placement per student, both in A; no duplicate active placement exists. Duplicate-create rejection was not exercised because this request forbids duplicate enrolments. |
| Unauthorised access | PASS for the existing E2E Test Student Two placement — signed-out full-enrolment read returned 401; Teacher and Parent full-enrolment reads returned 404. Existing unrelated-organisation Admin has no target membership and received 404 for the same record; direct enrolment URL showed no current access to this organisation. Teacher can read its assigned roster without gaining private enrolment administration. |
| Preservation and cleanup | PASS — final authorised read of complete Students (2), Enrolments (3) and Sections (3) collections exactly matches the initial successful snapshot, including record versions/statuses. No business records were created, edited, approved, applied or ended. All role sessions signed out and browser closed; existing local services remain running. |

Only this focused browser/data-read attempt ran, using normal configured accounts and existing generated client/routes. No database commands, code, migrations, permissions, roles, credentials or configuration changes; no broad audits or test suites. Ordinary sign-in/session audit effects only. To rerun approval/activation, a separately authorised test-data step must provide an eligible school student and reusable draft/approved enrolment (with the existing required authority); this test did not provision them. At the time of Test 3, tests 4–5 had not run; their later results are recorded below.

### 4. Fee preview matches the charges actually assigned (O13 / X5)

- **Role:** Organisation Admin.
- **UI:** School tools → Fees and dues → Fee mappings → Map a fee item to students; then Payments and receipts → Students → student's statement.
- **Steps:** Use an existing approved fee item and a designated target/period with no matching charge. Select Academic year, Applies to → One student or One section as designated, target, Period and Due date; click Preview students. Check intended student count, names, amount and total. In an authorised write pass, click Create mapping and charges once; reload mapping and student's statement.
- **Expected:** Preview includes only intended billable enrolments; one charge matches item/currency/amount/date; outstanding rises by that amount and prior payments remain unchanged. Do not repeat Ananya's existing Quarterly Tuition charge or record another payment. A duplicate mapping prerequisite blocks the test; don't change real mappings to proceed.

#### Test 4 result — PASS (2026-11-14)

| Check | Result and evidence |
|---|---|
| Eligible roster and preview | **PASS** — configured Organisation Admin selected active Quarterly Tuition, academic year 2026-2027 and Class 6 / Section A with distinct period “Manual Test 4 Section A 2026-11-14” and due date 2027-02-14. Existing enrolments show Ananya is the sole billable Section A student; E2E Test Student Two is not billable. Preview returned only Ananya, count 1, INR 12000.00 each and total. |
| Duplicate check | **PASS** — before creation, the only active mapping/charge was Quarterly 1 for Ananya; no mapping or charge existed for the test period. A fresh authorised read immediately before submission confirmed the same. |
| Create and read-back | **PASS** — one UI create returned 201. One new Section A mapping and exactly one charge for Ananya matched the preview amount/currency, period and due date. Mapping count rose 1→2 and charge count 1→2; the original charge version, amount and paid balance remained unchanged. |
| Student statement | **PASS** — Organisation Admin UI showed both charges separately: Quarterly 1 at INR 12000.00 with INR 1000.00 paid, and the new test period at INR 12000.00 with no payment. Total assigned INR 24000.00, paid INR 1000.00, outstanding INR 23000.00; existing receipt R-00000001 remained. |

Only the single authorised test mapping and its one generated charge, command/audit effects and normal sign-in/session audit effects were written. No duplicate charge, payment, code change, permission change, migration or broad test suite. No defect was reproduced.

### 5. Class attendance/progress reports match source records (O16)

- **Role:** Organisation Admin.
- **UI:** School tools → Payments and receipts → Students → Class / section, From, To → Show students → designated student's attendance/progress report actions → Statement and reports.
- **Steps:** Select Class 6 / Section A and dates containing the known attendance and published Mathematics result. Click Show students; open the designated student's attendance report and compare date/status with Attendance. Open progress report and compare subject/mark with Assessments and results. Use Print attendance report / Print progress report to inspect print preview, then cancel. Click Export CSV for the filtered class list and inspect it locally.
- **Expected:** Correct student/class/date scope; report values match source records; print is readable; CSV contains only the filtered class. No charges, payments or records change. Record unsupported output controls as gaps, not passes.

#### Test 5 result — PASS (2026-11-13)

| Check | Result and evidence |
|---|---|
| Report values | **PASS** — configured Organisation Admin selected E2E School One, Section A, 2026-11-12 to 2026-11-12. Ananya's attendance report showed one Present entry and zero Late/Absent/Excused, matching the existing submitted register. Her progress report showed the published Mathematics assessment from 12 November, mark 90.00 and grade A, matching Test 2's existing published result. |
| Print preview | **PASS** — both report buttons invoked the browser print action. Browser print-media previews and generated A4 preview PDFs retained readable report headings, date ranges and table rows. No physical print was sent. |
| Filtered CSV | **PASS** — Export CSV contained a header and only the two existing Section A students, Ananya and E2E Test Student Two; both rows had class/section A and no other class row. |

This was a read-only report/export check using existing records. No charge, payment, assessment, attendance, permission, code, migration or business record was changed; normal sign-in/session audit effects only. No broad suite ran. Other report types were outside this Test 5 pass.

## Existing documentation, duplication and freshness

The [documentation map](../README.md) lists individual references. This review focused on operating instructions, fixed MVP, roles and UI routes; it did not audit every historical contract or regenerate inventories.

| Existing documents | Finding / how to use them |
|---|---|
| Root [STATUS](../../STATUS.md), [README](../../README.md), [AGENTS](../../AGENTS.md), [package.json](../../package.json) | Current operating sources: `.env.runtime`, `npm run dev`, ports 5173/3000, role-specific credentials. STATUS has multiple historical “Latest” entries; use newest evidence per feature. Earlier login, setup-routing and smoke failures were corrected later. No remote deployed app URL is recorded. |
| [74 Fixed MVP Scope](../delivery/74_Fixed_School_ERP_MVP_Scope.md) | Authoritative four-role scope. Its current-milestone/status/conflict sections are dated adoption snapshots and lag November verification; not current test results. |
| [71 Manual guide](71_Manual_Testing_and_User_Journeys.md), this file | Existing guide reused. Old port 5195, legacy account names, closed-Family assumption and test-file-based walkthrough replaced with this checklist. |
| [73 School Admin Journey](73_School_Admin_User_Journey_Manual.md) | Overlapping 31 October walkthrough, historical rather than another current checklist. Obsolete literal account/reset instructions, separate School Admin framing and missing-timetable claim need reconciliation. Do not follow its reset command; use current STATUS rules. |
| [Planning index](../README.md) | Useful index; “73 numbered documents” and delivery counts/list lag added scope 74, although header links it. Admissions release wording is historical rather than a fresh UI finding. |
| Delivery 51/55/60; product 01–15; technical 16/19–22/24–25 | Broader plans/contracts; scope 74 supersedes conflicting phases, extra roles, MFA/invitation/independent-approval requirements and future modules. Reference material, not competing MVP acceptance. |
| Administration 66/68/69/70/72 | Existing sign-in/handoff/platform references. Older MFA/reviewer/onboarding blockers, particularly in 72, conflict with later password-based browser evidence; need historical notices/reconciliation. |
| Foundation 27–37; academics 42/53/54; family-access 38–50/57–59 | Domain/security/lifecycle references, not beginner instructions. Older proof/invitation paths do not establish fixed-MVP completion. TEST-only exceptions are not general linking/fee authority. |
| Admissions 61/63/64 | Enquiry/privacy/consent specifications, not released-UI or registration-to-enrolment manual evidence. |
| [FEATURE_GAPS](../brain/FEATURE_GAPS.md), feature-gaps JSON, generated contracts | Source/catalogue inventories. Dated priority notes still say Parent fees are not built and mention port 5195/migration head 0066; later STATUS supersedes those claims. Tables/routes/contracts do not prove UI completion. |
| [Archive](../archive/README.md), dated brain UI/evidence folders | Historical overlap: smoke reports, staff/Teacher quick references, student-profile and attendance checklists. Retain for traceability; don't copy their startup instructions or PASS as current four-role coverage. |
| [Frontend components](../../frontend/COMPONENTS.md) and frontend route/menu source | Contributor references used to find controls; static presence supports locations only. |

## Documentation gaps recorded in the November review

- **Parent onboarding:** This original gap was addressed by the 24 November connected walkthrough and checklist rows O9–O10. Configured-account finance acceptance is separate.
- **Admissions:** Test 3 approval/activation is blocked by current data: both E2E School One students already have active placements, with no draft/approved enrolment. An eligible existing student/test placement is needed before rerun. Registration/enrolment versus public enquiry/application/offer handling still needs a verified beginner sequence.
- **Academics and staff:** current subject/year/class creation, staff issuance/reset, nonteacher employees and full connected new-school-to-Teacher workflow need manual evidence.
- **Attendance and exams:** Teacher attendance and Teacher-created exam marks → Admin review/publication → Parent reads passed on 12 November, including draft exclusion. Attendance corrections/absence/empty variants, Admin exam creation, grade-only results and result corrections remain outstanding.
- **Finance:** wider fee-item creation/editing, mapping rules, refunds/reversals, payment variants and Parent access beyond the configured child remain unverified. Online payment is outside MVP.
- **Reports and communication:** Test 5 attendance/progress print and filtered CSV passed; other report types, Parent reports, Teacher announcements, bulk notices and fee reminders lack current manual evidence. Portal delivery does not prove email/SMS/push delivery.
- **Permissions and sessions:** arbitrary permission editing, profile removal, Teacher assignment removal, Parent expiry/revocation, phone/keyboard use, Back after logout and private drafts on context change need manual coverage.
- **Known discrepancy:** original organisation has three schools against limit one; unchanged. The new organisation's passing limit check does not resolve it.
- **Document freshness:** reconcile 73, stale status sections of 74, administration notes, planning index and dated FEATURE_GAPS notes before using them as beginner instructions. This update changes only this guide and STATUS, not historical specifications.

Requested focused Tests 1, 2, 4 and 5 passed; Test 3 was attempted and blocked before any enrolment write. Existing Test 3 roster/duplicate/access checks passed, but approval/activation remain untested. No broad suites or database commands were run; no deployment-readiness claim is made.

## Teacher attendance and assessment repair (2026-11-15)

Railway `DATABASE_URL` and the database TEST marker were confirmed before work. The configured local frontend still serves older code; `npm run dev` reported the app already running, and Windows denied process inspection. One configured Teacher sign-in attempt did not establish a stable browser session: `/api/v1/me` returned **401** after scripted navigation. The cause of that 401 was not established, so no configured-account write or repeated login was attempted. No Railway school, fee, assessment, or timetable record was changed.

| Check | Evidence | Result |
|---|---|---|
| Teacher attendance | Existing shared assignment guard rejected subjectless attendance registers with 404. It now checks the assigned section for attendance while assessment scope still requires the exact subject. Isolated authenticated browser: assigned class → roster → mark → Save → Submit; DB has one submitted daily register, Admin GET returns submitted, Teacher mark form disappears. | **PASS** isolated browser; configured-account browser **BLOCKED** by stale stack/401 |
| Teacher assessment | Isolated browser: assigned class and English subject → create one draft → reject 101/100 mark in the form → save 18 → Admin review/publish. Teacher did not receive review/publish control; another section's assessment read/create returned 404. DB contains one created assessment and published mark 18.00. | **PASS** isolated browser |
| Selection and feedback | Teacher creation form now uses full class labels from assignment grade/section, preselects a sole class/subject, hides denied whole-class choice and optional exam-period control, and shows create/save errors in the active form. Attendance empty state refers to the chosen date rather than claiming students are absent when a register exists. | **PASS** focused browser/code check |
| Phone width | The assessment results table initially widened the document beyond 360px; constrained School tools table containers. Repeated focused browser check has no document overflow. | **PASS** |
| Parent published result and attendance for this fixture | Separate Family browser regression passed linked-child reads and revocation. The Teacher fixture has no linked Parent, so its submitted register and published mark were **not** checked through a Parent session. | **NOT VERIFIED** for the connected chain |

Focused checks: Teacher browser journey **1/1 PASS**; subject-scope tests **5/5 PASS**; Family browser regression **1/1 PASS**; syntax checks PASS. The existing ten-student attendance browser test stopped on stale class-picker text before any write and was not used as acceptance evidence. A final read-only Railway query reconfirmed `myschool.environment=TEST` and **180 active simulation timetable slots**; all writes occurred in isolated fixtures.

## Teacher Attendance and Assessments UX follow-up (2026-11-16)

The configured `DATABASE_URL` still has the TEST marker. The standard local stack was already running, and it served the current Attendance and Assessments modules. A configured Teacher sign-in returned **200**, followed by `/api/v1/me` **200**. The earlier captured `/api/v1/me` 401 was a pre-login session probe, so it is not evidence of a Teacher login failure. One read-only E2E School One browser check received **200** from the Attendance, Assessments and Teaching assignments list URLs. The assessment form offered Class 6 / Section A, Class 7 / Section A and Class 8 / Section A; the Subject list awaited class selection. A read-only TEST query confirmed all three assignments and active years/sections, with rosters of 22, 6 and 6. No configured-account write was made, so that account's full write journey remains **NOT VERIFIED**. No reported Teacher create/mark API failure was reproduced in this check.

| Check | Evidence | Result |
|---|---|---|
| Teacher attendance and Admin read | Focused isolated authenticated browser: assigned class → Mark all present → individual Absent then Present adjustment → Save → Submit. The form became read-only; Admin GET showed submitted. Repeating Generate for the same class/date returned the same register ID; DB count stayed one. | **PASS** |
| Teacher assessment and Admin publish | Same browser journey: assigned English class/subject → double-click Create → one draft; 101/100 rejected beside marks; 18 saved; independent Admin reviewed and published. Teacher saw no review/publish authority. | **PASS** |
| Parent and scope | A synthetic verified Parent link in the disposable fixture exposed that same student's submitted Present entry and published 18/100 result. An unlinked student's attendance returned **404**. Other-class Teacher attendance Generate and assessment view/create returned **404**; focused same-class subject-scope checks were **5/5 PASS**. Portal reads used normal authorization with development access relaxation off. | **PASS** |
| Teacher form feedback | When assigned classes fail to load, the screen now retains the error instead of claiming assessments are current. Subject is disabled until a class/date has an assigned subject, with a hint and a specific empty option. The successful creation path passed in the browser; the error path and hint appearance were code-checked only. | **PARTIAL** rendered verification |
| Phone layout and simulation | Teacher assessment detail and Parent Family view had no document overflow at 360px. Railway TEST still had **180 active E2E School One simulation slots** after isolated tests. | **PASS** |
| Configured Teacher write journey | Live browser verified sign-in and relevant list reads only; no live attendance/assessment mutation or Parent read of those configured records. | **NOT VERIFIED** |

Focused final run: one Teacher/Admin/Parent browser test **1/1 PASS**, Teacher subject-scope tests **5/5 PASS**, edited JavaScript syntax checks PASS. Fixture writes stayed in disposable PGlite; Railway TEST was read only. The browser test's older text assertions were updated to current UI labels. No backend, schema, permission or school record changed in this follow-up.

## New Student to Parent journey follow-up (2026-11-16)

**Overall: NOT COMPLETE.** The first configured-account browser failure is before sign-in: `npm run dev` refuses to launch because port 5173 is occupied by KOPLA, an unrelated application. The MySchool backend on port 3000 was started independently with the existing `npm start`, but its running process predates the edits and could not be safely restarted; Windows denied process ownership inspection. No configured-account Student, enrolment, guardian, Parent or finance write was made on Railway TEST. The database TEST marker and development access relaxation off were confirmed before forward migration 0108; migration 108 installed on TEST.

| Requested step | Current evidence |
|---|---|
| Admin signs in and registers a new Student through the UI | **NOT VERIFIED in this connected run.** Existing isolated Student browser coverage remains separate. |
| Admin creates, independently approves and applies placement | **PARTIAL.** Focused API 7/7 PASS and isolated browser lifecycle 1/1 PASS, including current UI status and stable apply retry. The isolated browser fixture creates its enrolment through the API; this is not a new-Student UI-to-roster pass. |
| New Student appears in correct Teacher roster | **NOT VERIFIED** for a newly created Student in this run. |
| Admin creates a Parent login | **PARTIAL.** New guardian-detail form and `parent-logins` owner issue a temporary account with a school-scoped guardian portal role, no staff role and no child access before verification. Isolated owner API 1/1 PASS: same-key replay returns one account; changing the guardian conflicts; unknown guardian returns 404 and rolls back the credential. The form has not been rendered or submitted with a configured Admin account. |
| Admin verifies guardian relationship and binds Parent account | **BLOCKED / NOT VERIFIED.** The current normal owner requires a verified contact, invitation and claim, clean evidence, independent identity and relationship reviewers, then an academic purpose grant. No TEST-only confirmation or access relaxation was used. |
| Parent sees only linked child, school/class, published records and finance | **PARTIAL.** Family child list already projects school/class/section for linked children. `portal/child-overview` now returns a closed linked-child identity/placement DTO instead of 404; unlinked child, other-school child and revoked access return 404 in isolated browser tests. A Parent printable report now reads published results through the existing scoped owner; a published 18/100 fixture result rendered. Attendance/results/fees for the newly issued Parent are not verified because binding/link is unfinished. |

Focused checks: `tests/school-local-account.test.mjs` **1/1 PASS**; `tests/portal-http.test.mjs` **4/4 PASS**; `tests/browser/family-overview.test.mjs` **1/1 PASS**; the named Teacher/Admin/Parent browser scenario in `tests/browser/school-operations.test.mjs` **1/1 PASS**; `tests/enrolment-lifecycle.test.mjs` **7/7 PASS**; `tests/browser/enrolment-lifecycle.test.mjs` **1/1 PASS**. The enrolment API test had an obsolete MFA assertion, and the browser test expected lowercase `ended` while the UI displays `Ended`; both assertions were corrected to current behavior. A separate guardian collection browser run **FAILS before its journey begins**: its OIDC `#login` control is hidden in the current fixture, so no guardian action was exercised. These passing fixtures do not close the connected journey. Existing simulation timetable slots, historical enrolments and payments were not changed.

**2026-11-17 follow-up: PARTIAL.** Port 5173 still serves KOPLA; no configured Admin sign-in or Railway school-record write occurred. The first new Parent UI code failure was a missing `/parent-login.js` entry in the frontend server's static file map; it returned 404 despite the Setup import. The map is fixed. The isolated account test now mounts the production Parent form in a browser, submits through the generated identity client to the real isolated account API, confirms one credential, and passes **1/1** with its existing permission and replay checks. This is component/API evidence, not a connected guardian-detail or Student-to-Parent walkthrough: the synthetic onboarding owner lacks guardian-registry UI permission. The guardian-links browser fixture now uses its authenticated fixture session and current row action names. It exposed a phone-width toast intercepting Edit; the toast body now passes pointer events through while its close control remains interactive. Pending guardian-link collection/edit, guarded URLs and access loss **1/1 PASS** on desktop and phone. The independent verification and Parent account-binding chain were not exercised. New Student registration, active enrolment, Teacher roster, verified guardian account/link, Parent login and Family finance remain **NOT VERIFIED as one journey**. No TEST-only authorisation switch was used; simulation, historical enrolment and payment records were untouched. Next browser acceptance starts after the owning KOPLA task releases 5173 and `npm run dev` loads current code.

## Connected New Student to Parent attempt (2026-11-23)

**Overall: PARTIAL / FAIL for the complete connected journey.** Before writes, the configured Railway `DATABASE_URL` had its persisted TEST marker; development access relaxation and the legacy TEST-only Parent confirmation/fees switches were off. This was one actual UI walkthrough using the configured Organisation Admin and Teacher, a newly issued Registrar, and a newly issued Parent. Separate fixture tests below are regression evidence, not a substitute for the connected Parent acceptance.

| Journey step | Connected browser evidence | Result |
|---|---|---|
| Organisation Admin registers Student | In E2E School One, Admin used Add student. Students search returned the new `JOURNEY-20261123-01` record as Prospect. | **PASS** |
| Place, approve and activate | Admin created a 2026-2027 Class 6 / Section A Standard draft; a newly issued school Registrar signed in and approved it; the original Admin applied it. Detail showed Active and the intended year/section. The first browser probe closed before its response, and a retry left one extra isolated Draft for the same Student. | **PASS** for the selected placement; extra Draft remains on TEST |
| Teacher roster | The configured Teacher signed in. Attendance for Class 6 / Section A showed 24 students, with Journey Student exactly once on page 3 of 3. Opening Take attendance created one Open register with no marks saved. | **PASS** |
| Issue Parent login | Admin used Contact Test Guardian's guardian detail to create a Parent login through the mounted form. The Parent signed in and completed the required first-login password change. | **PASS** |
| Verify and activate guardian relationship | Admin used the new Account settings authenticator control to enroll and verify MFA, then created a Pending Parent link to Journey Student. **First failing control:** Contact Test Guardian has only unverified contacts; the available accounts do not have the distinct contact verification, invitation/claim, account binding, clean-evidence and independent relationship-review authority. The normal owners also require approved policies and a separate trusted evidence principal. No reviewer verified or activated the link, and no purpose grant was created. The pending detail now explains the independent-review handoff. | **FAIL / BLOCKED** at the normal guardian proof chain |
| Parent child and school/class view | The newly issued Parent signed in; Family displayed no children. The new Student's child overview, attendance and results returned 404 because the link/binding/purpose chain is unfinished. | **NOT VERIFIED** positive view; correct pre-link denial **PASS** |
| Parent published report and finance | No authorised linked-child Parent view was possible. Existing fixture coverage passed the scoped report/finance behavior, but this Parent saw no child or corresponding records. | **NOT VERIFIED** in the connected journey |
| Privacy | With the new Parent session, unrelated same-school and other-school child-overview requests returned 404. | **PASS** denial |

Focused checks requested for this work: initial API batch was **19/20** across enrolment lifecycle, school local account, portal HTTP and guardian authority; its sole failure was a historical migration-12 fixture using later grant helpers. That fixture was corrected and its failing case reran **1/1 PASS**. Isolated browser enrolment/guardian-link/family-overview checks **3/3 PASS**, Parent finance browser **1/1 PASS**, local MFA API **2/2 PASS**, and guardian collection browser **1/1 PASS** after updating stale restricted-view assertions. The configured browser rendered the new MFA setup and pending-link message. No TEST-only authorisation bypass was used; simulation timetable rows, historical enrolments and payment records were unchanged. The isolated extra Draft and unmarked Open attendance register remain for a supported owner cleanup if needed.

## Simplified Parent–Student MVP journey (2026-11-24)

**Overall: PASS for the complete connected Student → Parent MVP route.** The configured Railway `DATABASE_URL` carried its persisted TEST marker before writes. The legacy TEST-only Parent switches stayed off. Forward migrations 0109–0110 introduced a normal Organisation Admin approval record and kept the optional independent evidence workflow. The Admin selected only an already issued Parent login for the same guardian and school, entered a reason and explicitly checked the relationship confirmation. The approval records the Student, guardian, Parent membership/user, relationship type, approving Admin, time, version and Active status. The original guardian-link record remains Pending for the separate independent review workflow; the Admin approval is the live MVP access source. No contact OTP, invitation, MFA, evidence principal or independent reviewer was required for this action.

| Requested check | Actual configured-account browser / TEST evidence | Result |
|---|---|---|
| Admin selects and confirms | E2E School Org Organisation Admin opened the existing Journey Student ↔ Contact Test Guardian link in E2E School One, selected the existing newly issued Parent account, entered a reason and confirmed in the normal form. The detail displayed “Parent access is active.” Exactly one approval was Active. | **PASS** |
| Parent child and overview | The existing Journey Parent signed in and Family showed exactly one child, Journey Student. My Child showed E2E School One, Class 6, Section A. The linked child-overview endpoint returned **200** with the same closed school/class/section projection. | **PASS** |
| Attendance, published results and report | Parent opened attendance and results; both showed the correct empty published-record state. The printable child report also showed no published results. Linked attendance/results endpoints returned **200**. The new Student has no published attendance or result rows to display; no result was invented. | **PASS** for available records and empty states |
| Fees, payments and receipts | Parent opened Fees and payments. Family showed INR 0.00 assigned, paid and outstanding, with empty fee/payment tables. The linked fee statement returned **200**. TEST readback showed zero charges and payments for this non-billable Student. An unrelated Student's fee statement and existing unrelated receipt returned **404** to this Parent. | **PASS** for available records and isolation |
| Other children/schools | Same-school unlinked and other-school child overviews returned **404**. Parent Family showed no unrelated child. A cross-tenant confirmation and a Parent attempt to confirm were denied in the focused isolated test. | **PASS** |
| Revocation and restoration | Admin used Revoke relationship in the normal UI. The Parent's existing session then showed “No children available.” The focused API test confirmed revoked child overview **404**. Admin confirmed the same existing relationship again; Parent Family returned to one child and child overview **200**. TEST has one Active and one retained Revoked approval, with two confirm and one revoke audit entries. | **PASS** |
| Disposable probe records | TEST has one Active and one extra Draft enrolment for Journey Student, plus one unmarked Open attendance register for the selected section/date. Enrolment exposes approve/apply/end; attendance exposes generate/mark/submit/correct. Neither has a supported Draft cancel or empty-register discard command. Both records were preserved; no attendance mark, historical enrolment, simulation slot or payment was changed. | **REVIEWED; cleanup unavailable through a supported lifecycle** |

Focused verification: new Admin confirmation/lifecycle/privacy API test **1/1 PASS**; Family overview, portal HTTP and local Parent account checks **6/6 PASS**; existing Parent finance browser **1/1 PASS**. The first combined guardian-link/purpose regression batch was **8/10** because two assertions expected old behavior (basic login rejected for ordinary link collection and linked-child overview 404). Those assertions were updated to current MVP behavior and reran **2/2 PASS**. Generated client routes/types, JavaScript syntax and `git diff --check` passed. This result includes one connected authenticated browser walkthrough and does not depend on separate fixture tests alone.

## Connected New School to Teacher onboarding (2026-11-24)

**Overall: PASS for the configured E2E School Two; PARTIAL for the empty E2E Main School.** The configured Railway `DATABASE_URL` and same-target owner connection showed the persisted TEST marker before writes. This section records one connected authenticated Admin → Teacher browser path plus focused API/browser regressions; Parent linking was not retested.

| Step | Actual browser and TEST evidence | Result |
|---|---|---|
| First target: E2E Main School | Admin opened the permitted school and its direct school-role form. **First failure:** no eligible Teacher role was available. A single school-scoped Teacher definition with the existing ten Teacher permissions was provisioned on TEST. Admin created one isolated staff login, its initial password change completed, and Admin assigned its role through the direct UI. The school has only a Draft academic year; the Admin lacks calendar activation, subject and teaching-assignment authority, so a section/subject assignment could not follow there. The optional independently reviewed staff-access panel returned 409; direct roles loaded. | **PARTIAL / setup blocked** |
| Open configured School Two | Admin selected E2E School Two, whose active year, sections, subjects and student records were already suitable and whose Teacher assignments were empty. School One's 180-slot simulation was not used. | **PASS** |
| Issue and activate Teacher access | Admin used Manage staff to create one school-issued login. Teacher signed in and completed the mandatory password change. Admin selected the existing Seed Teacher school role and assigned it to the completed login; Active staff roles showed the new Teacher. | **PASS** |
| Assign teaching and timetable | Admin assigned the Teacher to active Class 6 / Demo attendance and Mathematics. Admin added one Tuesday 09:00–09:45 slot through Weekly timetable. | **PASS** |
| Teacher sign-in and scope | The Teacher's own account showed only E2E School Org / E2E School Two, the Mathematics assignment, today's slot and the assigned ten-student roster. The Teacher's Weekly timetable table showed Tuesday 09:00–09:45 for that class and subject. Teacher's own Draft assessment read returned 200. Another school assessment, that school's assignment list and another tenant returned 404. Focused scope tests denied another subject, class-level record and unrelated section. | **PASS** |
| Take attendance | Teacher opened a new 24 November daily register for the assigned class, marked all ten present, saved and submitted. The UI showed Submitted, ten present, zero unmarked and a read-only roster. | **PASS** |
| Assessment and marks | Teacher created one Draft Mathematics assessment for the assigned class and saved one 17/20 mark. The assessment remained Draft; no publication was requested. | **PASS** |
| Revoked/ended authority | The focused authenticated Teacher Overview browser test ended its fixture membership and verified protected reads were removed. The direct-role browser test revoked its isolated school role. The live School Two Teacher was left active for review. | **PASS in isolated lifecycle tests** |
| Preservation | TEST readback: School One still had 180 active timetable slots; School Two had one new active slot, one submitted register and one Draft assessment with one mark. Tenant payments counted nine after the walkthrough; no financial command was sent. | **PASS** |

Focused run of direct-role, school-login, Teacher assessment scope, timetable and browser lifecycle/attendance checks: **14 PASS, 2 FAIL, 1 SKIP** initially. The two failures were stale browser selectors after UI navigation and attendance label changes. The direct-role browser test was updated and reran **1 PASS**; the ten-student attendance browser test was updated and reran **1 PASS**. The remaining 14 passing checks were not repeated. The cross-school timetable race test remains skipped because its separate disposable database URL is not configured. No TEST-only authorisation bypass was enabled.
# New-school readiness follow-up (2026-11-26)

**Result: FAIL / BLOCKED for E2E Main School.** The configured Railway database was confirmed as TEST before any potential write; no database write was made in this follow-up. Read-only records show an active Main School, Draft 2026–2027 academic year, Draft Section A, an existing eligible Teacher role and issued staff binding, and no subject, enrolment, teaching assignment or timetable slot. Main Admin lacks `academic_years.activate`, subject setup and teaching-assignment write authority; no approved `activation.calendar` policy exists. The first remaining operational failure is academic-year activation. This is an authority and onboarding gap, not an invitation to grant the Admin extra rights automatically.

The normal Org Admin Staff Tools rendered a read-only eight-step School Readiness checklist at **3/8 ready** in a previously authenticated browser session. Its links lead to existing school setup, Manage staff and teaching tools; unavailable actions identify an authorised setup-owner handoff. A Draft section now has a normal edit status choice, guarded so only an active-year section can become Active. The independently reviewed staff-role 409 has an actionable explanation, while direct school-role assignment remains available. The saved browser session subsequently expired; one fresh configured Admin sign-in did not establish a session. **No connected Main School Admin → Teacher walkthrough passed**, and no roster, timetable, enrolment or tenant-isolation claim is made for Main School.

Focused command: `node --test --test-concurrency=1 tests/setup-api.test.mjs tests/setup.test.mjs tests/activation.test.mjs tests/setup-ui.test.mjs`. Result: **13 PASS / 3 FAIL**. Activation failures: clean internal evidence expected 200 but returned 404; scheduled policy recheck expected failed but completed. Setup UI failure: basic-auth organisation-scope guard expected false but returned true. After the section UI change, `node --test --test-concurrency=1 tests/setup-api.test.mjs tests/setup.test.mjs` passed **6/6**. `node --check` passed for the changed readiness, setup, generator and academic setup modules; `git diff --check` found no whitespace error. School Two's earlier connected Teacher PASS was not repeated.
# Main School blockers follow-up (2026-11-26)

**Result: PARTIAL; Main School NOT READY.** The Railway runtime connection confirmed the TEST marker and the owner connection matched its database target. No database writes were made. Main's academic year and section remain Draft; it has no subject, teaching assignment, enrolment or timetable. The activation capability exists but the existing owner roles lack `academic_years.activate`. Main also lacks the relevant subject and teaching capabilities. Direct staff-role assignment is the existing Teacher-role path; teaching assignment writes require scoped assessment create/view and attendance generate/view authority. No normal subject-creation UI or owner was found, and the current Platform module profile does not create the missing individual permissions and entitlements.

Fixed MVP scope excludes independent ordinary setup reviews. Calendar activation now uses the fixed ordinary profile if no policy is bound, retaining transactional audit, permission, entitlement and prerequisites. An explicitly bound calendar policy remains subject to its independent reviewer (`policy_versions.approve`) and current approval. The original focused test command (`node --test --test-concurrency=1 tests/setup-api.test.mjs tests/setup.test.mjs tests/activation.test.mjs tests/setup-ui.test.mjs`) passed **16/16** after correcting obsolete school-policy and basic-auth expectations. A separate ordinary calendar test passed **1/1**, including denial for a bound retired policy and audited activation without a binding. These are isolated tests; Main's activation and the Admin → Teacher browser journey were not completed. Browser verification remains **BLOCKED** after the earlier expired session and unsuccessful configured sign-in.
# Main School subject management follow-up

**IN PROGRESS / NOT READY.** Inspection identified that the runtime grant definition lacked section status updates required by the existing activation edit. The grant definition was corrected, but it has not been applied to TEST or verified through the UI. Subject management and the requested provisioning, access tests and browser walkthrough remain outstanding. No database write or authentication attempt occurred in this follow-up. Syntax and whitespace checks passed.
# Main School grant application (2026-11-26)

**Grant PASS; school readiness FAIL / incomplete.** The configured runtime and owner connections matched the same Railway database and its persisted environment marker was TEST. A restricted runtime role received only `UPDATE (status)` on `app.sections`; PostgreSQL reported column UPDATE true and table-wide UPDATE false. This confirms the installed grant, not an authenticated lifecycle update. No school records were changed. Subject CRUD, Platform provisioning, Main School activation and assignment, focused security tests and the browser walkthrough remain outstanding; the previous session had expired and no repeated login was attempted.
# Subject Management (2026-11-26)

**Partial PASS.** Subject setup uses the existing tenant/school subject table, versioned setup owner, generated routes and School setup UI. Creation, editing, retirement and reactivation are scoped by permissions and plan capabilities and recorded in the transactional audit. The existing unique school/code constraint rejects duplicate codes. Railway runtime/owner targets and TEST marker were confirmed before granting only required subject columns; no TEST subject or school data was created. The configured Main School account still lacks the subject permissions and entitlements and its expired session was not retried.

`node --test tests/setup-api.test.mjs tests/setup-ui.test.mjs`: **7/7 PASS**. The focused subject case covered create, duplicate rejection, name/code edit, retirement/reactivation, audit, inaccessible other school/tenant, Teacher write denial and appearance in the teaching-assignment subject API. The isolated authenticated browser case `node --test --test-name-pattern='Organisation Admin creates and reloads' tests/browser/setup.test.mjs`: **1/1 PASS** for creation, reload, edit, retirement and reactivation. Selecting the created subject in the teaching-assignment browser form and configured-account acceptance remain **NOT VERIFIED**.
# Urgent browser check (2026-11-26)

**Partial; Main School not ready.** The configured runtime database reported its TEST marker. Existing Organisation Admin signed in (HTTP 200), opened E2E Main School → Academic years → 2026–2027. The year was Draft and no Activate action was offered, so no activation request was submitted. The account lacks `academic_years.activate`. Existing Platform Admin signed in (HTTP 200); Module access showed the organisation already on Complete and provided profile selection, with individual staff roles managed in the organisation. No role-permission provisioning action was established. No grants or business records were written.

Existing School One Teacher signed in (HTTP 200) and the dashboard showed Mathematics timetable entries and assessments; the detailed timetable and requested attendance/assessment writes were not completed. Existing Parent signed in (HTTP 200); Family showed one child with school, class and section. Attendance history and published Mathematics results loaded. Fees and payments showed assigned, paid and outstanding amounts and a receipt row; receipt detail was not verified. Student enrolment, Parent creation/link, timetable generation and assessment publication were not attempted. No complete operating-school journey is claimed.
# Main School Admin to Teacher browser journey (2026-11-28)

**PASS for the requested Main School Teacher/Student workflow; readiness 8/8.** The runtime and owner URLs matched the Railway TEST target and the persisted TEST marker was checked before writes. Migration 0111 adds `academic_years.activate` to the bounded onboarding owner profile; the school-plan capability includes activation. The existing Main School school-scoped owner received that permission with a transactional audit. Explicitly bound calendar policies retain their independent approval gate.

The configured Organisation Admin opened 2026–2027, activated it, and saw Active after reload. Admin edited existing Class 6 / Section A to Active (PATCH 200), created Mathematics (201), assigned the existing Onboarding Journey Teacher to that section and subject (201), and added Monday 09:00–09:45 (201). The checklist showed 8/8 after the following enrolment. Teacher sign-in worked and the weekly list and matrix showed the assigned lesson. Teacher access to another tenant's assignment list returned 404. School One's 180 active slots and E2E School Org's nine payments remained present.

For a roster, Admin created the isolated Student `MAIN-TEST-20261127` and a non-billable enrolment. The first Draft create returned 403 because its obsolete policy gate remained; the ordinary MVP Draft path was corrected and retry returned 201. Approval reloaded as Approved; apply returned 200 Active. Teacher saw the one-student roster, marked Present and submitted the 27 November register (mark and submit 200; Submitted). Teacher created the Draft `Main School TEST Mathematics 2026-11-28` assessment (201); after a scoped, audited `enter-results` capability grant, Teacher saved 17/20 (200) and reload showed 17.00. Results were not published. Main School subject, assignment and assessment capabilities were scoped and audited on TEST; no production or simulation/finance records were changed.

Readiness reads were batched and bounded list/lifecycle deadlines increased after observed request aborts. The Teacher timetable matrix now derives classes from authorised assignments. Focused activation and setup tests **16/16 PASS**, school-plan/creator **3/3 PASS**, enrolment lifecycle/onboarding **9/9 PASS**, and the added new-owner activation permission assertion **1/1 PASS**. Future general provisioning of subject and operational capabilities remains a separate outstanding setup gap; the Main School correction does not prove a fresh school receives them automatically.
# Fresh school browser verification (2026-11-28)

**Connected workflow PASS after provisioning fixes; first-attempt automatic provisioning is not yet browser-proven.** The configured database reported TEST before writes. Platform Admin created `Fresh School TEST 4a299d83`, issued its Admin login, assigned Complete and School Core, and activated the organisation. The Admin changed its temporary password and created `Fresh Journey TEST School`. Campus was initially unavailable because the plan omitted campus capabilities. Migration 0112 fixes that plan provisioning and the bounded owner's school activation permission. Platform Admin resaved the fixture plan through the UI; Admin created the campus, 2026–2027 year and term and activated both school and year (200). Admin created a programme, Class 6 and Section A and activated the section (201/200).

Subjects and Teacher operations were initially missing from the profile. Migration 0113 provisions the corresponding capabilities, bounded owner operations and a school-scoped Teacher role via the existing plan action. The fixture plan was resaved through the UI and restored to one school. A frontend basic-assurance scope check was aligned with the backend to show permitted organisation-scoped controls. Admin created Mathematics, issued a Teacher login, selected and assigned the provisioned role, assigned the Teacher to the section and subject, and created a Monday 09:00–09:45 slot. Teacher changed the temporary password and saw the assigned class and timetable.

Admin created one Student `FRESH-STUDENT-01` and created, approved and applied its non-billable enrolment (201/200/200). Teacher saw that Student, submitted the 28 November attendance register (generate 201, mark/submit 200), created a Draft Mathematics assessment (201) and saved 17/20 (200; UI 17.00). The checklist showed 8/8. Cross-tenant and cross-school assignment requests returned 404/404. Focused plan, setup UI, workspace, direct-role and Teacher subject-scope tests passed **13/13**. School One retained 180 active timetable slots and E2E School Org retained nine payments. No fixture-specific SQL permission repair or authorization bypass was used. Because this fixture's plan had to be resaved after the source migrations, another first-assignment browser run is still needed to prove the final code's entirely fresh path.
# Final MVP browser acceptance (2026-11-29)

**FAIL / incomplete; pilot readiness not established.** Railway TEST marker confirmed. No fixture-specific permission SQL or authorization bypass was used.

| Check | Result | Browser evidence |
|---|---|---|
| First plan assignment | FAIL | New `MVP Acceptance TEST 20261128` organisation and Complete profile created through Platform UI. First School Core submission returned 409 and left the plan unassigned. After organisation activation, the same unassigned plan action returned 200. Root cause of the first 409 is unconfirmed. |
| Organisation Admin | PARTIAL | On the earlier fresh school, Admin reviewed and published the Teacher assessment (200/200; 17/20 displayed). School setup and enrolment were not repeated in this acceptance turn. |
| Teacher | PARTIAL | Existing Teacher signed in and reopened the assigned weekly timetable and previously submitted 28 November attendance register. New attendance and assessment writes were not repeated in this turn. |
| Parent | PARTIAL / BLOCKED | Fresh school Admin's Parents and guardians action was disabled by current permissions, so a new approval was not completed. Existing School One Parent viewed one linked child, attendance, published results, fees and receipt detail (200); a different student returned 404. |
| Reliability and isolation | PARTIAL | Saved timetable, submitted register and published assessment reloaded. At 390px the Parent page had no horizontal overflow. Duplicate-retry behavior and broader current-run isolation were not exercised. School One retained 180 active slots and E2E School Org nine payments. |

The only existing business-record write was publication of the labelled Fresh TEST assessment. The acceptance organisation, membership and plan are isolated TEST records. No automated tests were run in this acceptance turn; `git diff --check` passed. Earlier completed fresh-school Teacher/Student browser evidence remains in the preceding section.

## Dated School Admin browser evidence

### Student enrolment to published results MVP (2026-11-30)

Railway runtime `DATABASE_URL` was confirmed as the disposable TEST target before any write. The walkthrough used E2E School One, the configured Organisation Admin and the existing assigned Mathematics Teacher only.

| Step | Result | Browser evidence |
| --- | --- | --- |
| School Admin context | PASS | E2E School Org and E2E School One were selected; active `2026-2027` and `Class 6 / Section A` were used. |
| Student enrolment | PASS | Created `MVP TEST Student 20261130` / `MVP-TEST-20261130-001`; created, approved and applied the non-billable placement. The enrolment remained Active after reload, and the filtered Student roster showed the same Student in `Class 6 / Section A`. |
| Teacher attendance | PASS | The Teacher saw the same Student in the 30 November 2026 register, marked the class complete with the new Student Present, saved and submitted. After reload, Class 6A showed Submitted, read-only, 25 Present and the same Student Present. |
| Teacher marks | PASS | Created `MVP TEST Mathematics 20261130`, Class 6A Mathematics, maximum 20. Entered 17 for the new Student and saved. The assessment reloaded with 17.00. The other labelled TEST roster members were marked absent to satisfy the all-roster result prerequisite. |
| School Admin review and publication | PASS | An initial review correctly returned 409 because the roster was incomplete. After the Teacher completed the remaining TEST results, the Admin marked the exact assessment Reviewed, then Published. A full reload showed Published and the same Student at 17.00 / 20. |
| Preservation | PASS | Read-only owner confirmation on the same Railway TEST database found 180 active E2E School One timetable slots. No timetable write occurred. |

Fixes applied:

- Enrolment and Student class filters now use explicit `Grade / Section / Academic year` labels instead of ambiguous repeated `A` and `B` values.
- Assessment review is exposed only when every roster Student has a result, and the UI now states that prerequisite.

Verification: focused Phase 1 assessment regression 2/2 PASS; JavaScript syntax, editor diagnostics and `git diff --check` passed. The separate focused Student browser test was attempted and failed at its existing strict `.record-details` selector (`students.test.mjs:127`); the complete connected browser journey above passed independently.

### School Admin core operations follow-up (2026-11-29)

Configured runtime and owner connections matched and the database marker was TEST. One configured Organisation Admin browser sign-in returned 200.

| Operation | Result | Browser evidence and diagnosis |
| --- | --- | --- |
| Parent management | FAIL | Main School button disabled with current-permissions message, without an API request. Main owner lacks guardians.view.personal and guardian_links.view.personal; School Two's organisation owner has both. Main guardian list/view capabilities are active. No approval attempted. |
| Assessment review/publish | FAIL | Draft assessment detail has no review action. The result was entered by a different user and owner review/publish role permissions exist; assessment review/publish capabilities are absent. No publication attempted. |
| Fees and payments | FAIL | Main fee items screen has no create action. Owner fee_items.create permission and its capability are absent. No fee or payment created. |
| Other core operations | NOT TESTED | Staff creation, Student edit/roster, attendance correction, communication and full reports were not retried. |
| Fixture reliability | PASS | Isolated enrolment fixture reuses existing capability definition; the focused school-operations browser test passed twice, including its conflict assertion. |
| Preservation | PASS | Read-only counts show 180 active School One slots and 9 E2E School Org payments. No database writes in this follow-up. |

No role or entitlement correction has been implemented. Parent management, results publishing and finance workflows remain incomplete; School Admin is not operational.

### School Admin priority browser check (2026-11-29)

Railway `DATABASE_URL` environment marker: TEST. Existing Organisation Admin session; E2E Main School, with a read of the E2E School Two guardian list.

| Operation | Result | Browser evidence |
| --- | --- | --- |
| School setup | PARTIAL | Active year and section; created `ADMINTEST-SCI` (201), edited (200) and reloaded the saved name. Grade and section writes not repeated. |
| Staff | PARTIAL | Existing Teacher and Mathematics assignment visible; new login/access not attempted. |
| Student | PARTIAL | Labelled `ADMIN-TEST-20261129` created (201); non-billable enrolment created, approved and applied (201/200/200), Active; class dashboard count 2. Edit and named roster not checked. |
| Parents | BLOCKED | Main School Parents and guardians button disabled with current-permissions message; no request. School Two guardian list opened; account creation/link not performed. |
| Timetable | PARTIAL | Existing Monday lesson displayed; Tuesday 09:00 Mathematics lesson persisted. Duplicate Monday POST returned 409; after fix the same attempt displayed conflict guidance and remained one Monday slot. Generation not checked. |
| Attendance | PARTIAL | Existing Student attendance report showed Present on 27 November; correction not performed. |
| Exams | BLOCKED | Draft assessment and 17/20 progress report displayed; review action unavailable. Corrected inaccurate prerequisite guidance. No publish performed. |
| Fees | BLOCKED | Empty fee-items list has no create action; existing Student statement showed 0.00 due. Fee assignment and synthetic payment not performed. |
| Communication | NOT TESTED | No notice sent. |
| Reports | PARTIAL | Attendance report and draft assessment progress report opened; zero-balance fee statement opened. Complete totals/financial report not verified. |

The requested everyday Admin acceptance is not complete. The isolated focused browser regression failed in fixture setup with duplicate capability-definition key before reaching its assertion. Syntax and whitespace checks passed. Test writes were the labelled subject and Student/enrolment and the Main School Tuesday slot; no payment or attendance writes. Existing School One simulation and payment counts were not rechecked in this run.
