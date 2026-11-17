# 02 — People and academic flows

All flows require validated tenant context, scoped permission, allowed state transition, concurrency control and audit. Proposed statuses below must become enumerated transition contracts before development.

## P01 — School setup and administrator activation

**Actors:** verified tenant owner, school administrator, platform onboarding operator. **Owners:** Tenancy, Identity, Authorisation, Academic structure.

1. Verify organisation ownership through the agreed onboarding process; create tenant in `onboarding` state.
2. Define schools, campuses, timezones, accounting entities and effective campus/entity assignments.
3. Configure calendar, grades, sections, capacities and reference-number scopes. Preview conflicting dates and missing assignments.
4. Invite owner and staff with bounded roles; verify login and require privileged MFA.
5. Review configuration and minimum contacts, then activate the school.

**Alternatives/recovery:** invitations expire or are withdrawn; setup can be resumed without duplicate tenants. Owner recovery uses separately verified evidence and an audit trail. Last-owner removal is blocked. Calendar changes after operational use require impact preview and controlled correction.

**Acceptance:** activation fails for missing required configuration; lower-scope administrators cannot grant wider roles; a school administrator cannot see sibling-school records without a grant.

## P02 — Student, family and guardian verification

**Actors:** registrar, guardian, authorised safeguarding reviewer. **Owner:** Students; login linking belongs to Identity.

1. Create a student record with minimum required identity details and a tenant-local identifier.
2. Search possible duplicates within authorised scope. A name or phone match proposes review and never merges automatically.
3. Record guardian relationships, contact preferences and who may receive which information.
4. Verify authority by the school-approved process. Guardian link state: `pending → verified → active`; alternatives `rejected`, `restricted`, `revoked`, `ended`.
5. Issue an expiring invitation tied to the verified grant. Account acceptance proves login control, not guardianship by itself.
6. Show an access preview before activation; retain the evidence reference in restricted storage.

**Edge cases:** multiple households, siblings with different guardians, shared phones, recycled email/phone, disputed authority, confidential contact details and student self-access. A guardian can have several independent grants; family grouping alone grants no child access.

**Corrections:** relationship restrictions apply immediately to subsequent authorisation checks. Duplicate merge is a reviewed, same-tenant workflow preserving aliases, provenance, financial references and history. Unmerge feasibility must be decided before enabling merge. Cross-tenant identity merge is excluded.

**Acceptance:** a pending/disputed link exposes no child record; one sibling's grant does not unlock another; restricted guardians cannot obtain details through exports, notices or thumbnails.

## P03 — Enrolment and placement

**Actors:** registrar, academic approver. **Owners:** Students for enrolment; Academic structure for programmes and placement targets.

Proposed participation states: `draft → approved → scheduled/active → ended`; terminal draft alternative `cancelled`. Dates and status must agree; a scheduled enrolment does not appear in today's register.

1. Select school, programme, year, grade, section and effective dates.
2. Validate year/calendar membership, section school/campus, eligibility and capacity.
3. Resolve duplicate or overlapping placement. Parallel programmes require an explicit approved allowance.
4. Approve and activate/schedule placement with version checks.
5. Emit subsequent roster/fee-review tasks. Enrolment succeeds independently of a failed notification; charges require an explicit fee policy.

**Withdrawal:** request → reviewed → approved → scheduled/applied. Record reason with restricted visibility where needed; end placement without deleting student history. Unsettled balances create finance tasks and do not silently disappear.

**Acceptance:** concurrent admissions cannot bypass capacity policy; accidental overlapping enrolments fail; backdated changes identify affected attendance, fees and reports for review.

## P04 — Staff assignment, substitution and departure

**Actors:** HR administrator, academic head, assigned staff. **Owners:** Workforce employment; Academic structure teaching assignment; Authorisation access grants.

1. Create employment period and verified staff membership.
2. Assign dated school/section/subject responsibilities; identify approval delegation separately.
3. For absence, create bounded substitute assignments with start/end dates and selected records/tasks.
4. Departure request records effective end, asset return and handover tasks.
5. End employment and applicable assignments; invalidate membership/access versions synchronously when departure takes effect.
6. Track unmarked work, open cases, approvals and assets until a recipient acknowledges handover.

Asynchronous events update rosters and notifications; they are not the sole mechanism for denying departed staff. Historical authorship remains unchanged. Leaving one school/tenant must not end unrelated memberships.

**Acceptance:** next protected request after effective revocation fails; substitution expires; departing staff's records retain attribution; self-approval is prohibited where separation is required.

## P05 — Daily attendance

**Actors:** assigned teacher, attendance administrator, parent with published child access. **Owner:** Attendance.

1. Generate a dated roster from active enrolments and approved exceptions. Record the roster version and school-local date.
2. Mark each student with configured codes: unknown, present, absent, late, authorised leave and other approved categories.
3. Save draft, validate completeness and submit: `open → draft → submitted → locked`.
4. Notify authorised recipients only after the configured review; urgent safeguarding escalation has a separate policy.
5. Correct submitted entries through reasoned amendments; record before/after, approver when required and affected notices.

**Edge cases:** holidays, half-days, section transfers, backdated enrolment, duplicate teacher submissions, cancelled sessions, unsubmitted registers and network interruption. No marking defaults to present. Session attendance beyond daily registers is later scope.

**Acceptance:** concurrent edits conflict clearly; missing registers appear to staff; correction does not erase the original entry; notifications follow current guardian restrictions.

## P06 — Assessment, progress and report publication

**Actors:** assigned teacher, moderator, academic approver, family. **Owners:** Assessment, Progress support, Documents.

1. Approve versioned grading scheme, components, weights, rounding, pass rules and missing/exempt/absent treatment.
2. Assign eligible students and attempts; enter draft marks with range and completeness validation.
3. Submit → moderate → approve. Reopened work records reason and returns to the appropriate review state.
4. Preview report layout and selected progress observations. Internal notes remain excluded unless explicitly approved for family visibility.
5. Publish an immutable result snapshot and issue a versioned document with provenance.
6. Notify verified recipients; failed document rendering or delivery creates a retryable task with visible status.

**Correction:** published result → correction requested → reviewed → approved → new publication. Mark the earlier version superseded, preserve history and notify affected recipients. A revaluation does not automatically alter placement.

**Decision required:** whether result visibility waits for successful document issuance; proposed default is to publish the approved result independently and show report generation status.

**Acceptance:** parents cannot see drafts through API, document job or download; weighting and missing-mark rules produce agreed examples; corrected reports identify revision; reports never pull live marks into an already issued document.

## P07 — Progression and academic-year rollover

**Actors:** academic head, registrar, finance/operations reviewers. **Workflow owner:** Student lifecycle orchestration.

1. Prepare next-year calendar, grade mapping, sections, capacities, curriculum and assignment drafts.
2. Generate candidate progression decisions with evidence; automated suggestions do not approve placement.
3. Review promote/repeat/conditional/move-down/skip/graduate decisions, unresolved results and student choices.
4. Preview new placement, duplicates, capacity, fee/material/service changes and exceptions.
5. Approve the batch, schedule effective dates and apply each student's placement atomically.
6. Report applied, failed and unresolved items. Safe rerun processes only unfinished items.

Batch states: `draft → validated → approved → scheduled → applying → completed/completed_with_exceptions`. A cancellation before application preserves the draft. After application, correction uses explicit compensating placement changes; no blanket rollback erases subsequent activity.

**Acceptance:** repeated execution creates no duplicate enrolment; unresolved students remain visible; graduation retains alumni/history; year rollover does not carry confidential access or teacher assignments forward without review.

## P08 — Internal and external transfer

**Internal:** source request → destination acceptance → approvals → scheduled → applied. Lock/check source and destination versions and capacity. End old/create new placement in one application transaction. Money movement, service cancellation and material exchange remain separately approved tasks.

**External:** source-approved selected export → destination review → validated import → new local enrolment. Manifest includes schema version, provenance, record list, authority, expiry and integrity evidence. Destination verifies recipient and rejects unexpected records. Confidential records require specific authority; ordinary tenant APIs never query both tenants.

**Acceptance:** retry creates no duplicate placement; conflicting destination capacity leaves source placement unchanged; an external package cannot grant source login access; rejected import has no hidden student or financial effects.
