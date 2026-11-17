# School ERP — Fixed MVP Scope (authoritative)

Status: **fixed product definition**, adopted 2026-11-06. This document is the single reference for reviews, decisions and Copilot work. It supersedes every earlier goal, guide, audit and plan listed under [Superseded documents](#superseded-documents).

## Principles

- Build a practical school management system, not an enterprise platform.
- Reuse existing code where it works. Change conflicting backend controls deliberately and test them. Never bypass them silently.
- Verify each goal in the test database with real test logins and real UI operations before marking it complete.
- Out of scope now: policy-management screens, MFA/OTP, invitation and claim flows, independent approval workflows, advanced analytics, student login portals and unrelated features.

## Roles (four)

| Role | Purpose |
|---|---|
| Platform Admin | Manages organisations, plans, Organisation Admins and organisation-level permissions |
| Organisation Admin | Main administrative user. Manages one or more schools within the organisation |
| Teacher | Classes, timetable, attendance, exams and marks for assigned classes only |
| Parent | One login. Sees only linked children: attendance, published marks, reports, fee dues, payments, receipts and notifications |

There is no separate School Admin role. Students are school records and have no login.

## Goal 1 — Platform Admin

- Create and manage organisations.
- Onboard schools under organisations.
- Create Organisation Admin login accounts.
- Assign plans and enabled modules to organisations.
- Manage organisation-level permissions and access.
- Activate, suspend or disable organisations.
- View platform-wide summaries and organisation status.

Platform Admin controls which organisations can use which features. Organisation Admin manages schools within those permissions.

## Goal 2 — Organisation Admin

| Area | Required functionality |
|---|---|
| Schools | Create, configure and manage schools |
| Staff | Add teachers, drivers and other employees; create and reset logins |
| Academics | Academic years, classes, sections, subjects and timetables |
| Students | Register, edit, enrol and manage student records |
| Parents | Create parent login accounts; link children (one parent to many students, one student to many parents) |
| Attendance | View and manage attendance |
| Examinations | Create exams, manage marks, publish results |
| Finance | Set school fees, record payments, track dues |
| Notifications | Send announcements, fee reminders and relevant updates |
| Reports | School, class, student and fee reports |

An Organisation Admin operates only within the organisation and schools they are authorised for.

## Goal 3 — Teacher

Dashboard: My Classes (assigned classes and subjects), Timetable (daily and weekly), Attendance (mark and submit), Exams & Marks (enter marks for assigned students), Students (relevant class information), Announcements (school and class updates).

A teacher must not see another teacher's classes or unrelated student records unless explicitly authorised.

## Goal 4 — Parent

Dashboard: My Children (for example, Class 6 · Section A and Class 3 · Section B), each with Attendance, Results and Fees. Also Attendance, Exam Results, Fees & Payments and Notifications.

- One parent login regardless of the number of children.
- Parent access is limited to linked children.
- Visible: attendance, published marks, reports, fee dues, payment history, receipts and school notifications.
- Online payment collection is a later integration. Tracking payments and dues is in the MVP.

## Authentication decisions (fixed)

| Requirement | MVP decision |
|---|---|
| Username and password sign-in | Yes |
| Organisation Admin creates staff and parent accounts | Yes |
| Admin sets and resets passwords | Yes |
| Student login accounts | No |
| MFA / OTP | Not now |
| Parent invitations | Not required |
| Independent approval for ordinary parent links | Not required |
| Secure password storage and access isolation | Required |

## Seven workflow goals (verification order)

Each goal is complete only when its steps pass in the test database through the UI.

1. **Platform Admin onboarding:** create organisation → assign plan and permissions → create Organisation Admin.
2. **Organisation Admin setup:** sign in → configure school → create classes, subjects and timetable.
3. **Staff and teachers:** create teacher login → assign classes → teacher sees schedule.
4. **Students and parents:** register students → create parent login → link children.
5. **Daily school operations:** teacher takes attendance → enters marks → results published.
6. **Parent experience:** parent signs in → sees children, attendance and results.
7. **Fees and communication:** Admin records fees and payments → parent sees dues and notifications.

**Current milestone:** Goal 1 → Goal 2 → school setup (the first part of workflow 1 and 2). Complete and verify it before moving to the next milestone.

## Current status against this scope

Recorded from existing evidence only. Nothing below is marked complete until the test-database UI verification passes.

| Area | Evidence | Status |
|---|---|---|
| Admin sign-in and workspace | Browser evidence on the test account | Partly verified |
| Organisation Admin school setup | Setup/calendar journeys have passing evidence at recorded revisions | To re-verify under this scope |
| Staff login creation | Current issuance owner accepts basic assurance; configured Teacher password login succeeded at basic on 2026-11-15 | Login is not MFA-blocked; issuance journey remains separately unverified |
| Parent login and children | `e2e.parent` signs in; Ananya is hidden by a proof gate after password change | Blocked (proof refresh needed) |
| Parent results | Published results exist in the test data; the family portal is enabled only by a dev flag | Blocked until the parent check passes |
| Teacher flows | Attendance and assessment screens exist; teacher end-to-end not verified | Not verified |
| Fees and notifications for parents | Parent fee view needs a new permission; not built | Not built |
| Platform Admin onboarding | Plans and activation designs exist; end-to-end not verified | Not verified |

## Known conflicts with this scope (change deliberately, then test)

1. Historical MFA conflict resolved for staff issuance: [school-local-account.mjs](../../backend/access/school-local-account.mjs) accepts basic assurance and migration 0084 permits it. Password reset retains a separate MFA/strong requirement; the configured Teacher's current login succeeded at basic on 2026-11-15.
2. Admin account issuance requires the owner-template binding in `school_issue_local_account` ([0056](../../database/migrations/0056_school_local_account.sql)). Must allow the Organisation Admin.
3. Parent-to-student binding requires invitation, claim, and independent reviewer chains (see [account-invitations](../../backend/registry/account-invitations.mjs), [account-owner](../../backend/objects/account-owner.mjs), [guardian-review](../../backend/registry/guardian-review.mjs)). Conflicts with "invitations and independent approval not required".
4. Password changes bump `security_version`, which silently removes children from the parent portal until proofs are refreshed ([0037](../../database/migrations/0037_guardian_purpose_owner.sql)). Needs an Admin-driven refresh path that keeps audit.
5. Teacher results and staff roster rendering had static findings, not yet reproduced at runtime.
6. Development-only switches (`MYSCHOOL_DEV_RELAX_ACCESS`, `MYSCHOOL_DEV_FAMILY_PORTAL`) are test aids only. They must stay off in production and are not acceptance evidence.

Schema changes go in new forward migrations only. Migrations 0001–0066 are preserved.

## Acceptance rules

- Verify in the test database only, with real test logins through the UI.
- Record PASS, FAIL or BLOCKED for each step. Do not mark a goal complete from fixtures, static review or syntax checks.
- Parent and teacher checks must include a negative test: unrelated students, classes or unpublished results must not be visible.
- Keep credentials out of documents and code. Passwords live only in `.env.runtime`.

## Superseded documents

The following are obsolete as sources of scope or status. They remain as historical references only. Where they conflict with this document, this document wins.

- Planning delivery: [51 MVP Delivery Reset](51_MVP_Delivery_Reset.md), [55 Phase 2 Family and Expansion](55_Phase2_Family_and_Expansion.md), [60 Phase 1 School ERP Plan](60_Phase1_School_ERP_Plan.md)
- MVP owner notes: [53 MVP Enrolment Owner](../academics/53_MVP_Enrolment_Owner.md), [54 MVP Attendance Owner](../academics/54_MVP_Attendance_Owner.md)
- Product and technical plans: [product/](../product/) and [technical/](../technical/) documents, where they describe scope, phases, or acceptance beyond this list
- Guides and journeys: [guides/71](../guides/71_Manual_Testing_and_User_Journeys.md), [guides/73](../guides/73_School_Admin_User_Journey_Manual.md)
- Dated audits and goal reports, including the G01, G01-V, G01-P, G01-T, G01-F, G02, G02-A and G02-B analyses recorded in the session history
- The earlier "school admin" framing. The role is now Organisation Admin.
