# 12 — Detailed final-phase feature flows

This document plans the full target platform beyond the pilot. A later delivery date does not remove a feature from the target plan. Each module still requires field-level contracts and market-specific rules before it is built; the intended flows, relationships and failure handling are defined here.

## E01 — Curriculum, electives and timetable

**Actors/owner:** academic planner, head, teachers / Academics. **Prerequisites:** approved calendar, sections, workforce availability and room/resource capacity.

Curriculum: `draft → reviewed → approved → effective → superseded`. Define compulsory/elective subjects, prerequisites, credits/contact hours and grade mappings. Student subject choice: requested → eligibility checked → capacity reserved → approved → active/withdrawn. Choice windows and late changes are explicit; no silent subject removal after marks exist.

Timetable: draft → constraint checked → reviewed → published → amended. Check staff overlap, teaching group overlap, room/resources, breaks, campus travel time, part-time availability and required subject hours. Unsolvable constraints produce a explainable conflict list, not a false valid schedule. Substitution changes a dated occurrence or range with bounded access and notice.

**Failures/corrections:** room closure, teacher departure, holiday, mixed-calendar groups, elective under-enrolment and timetable change after attendance/assignment publication. Preserve original occurrence context and create reviewed amendments; notify affected assigned people only.

**Acceptance:** one teacher cannot be assigned conflicting teaching slots without an explicit approved exception; a curriculum revision does not recalculate historical published results; an elective waitlist cannot overfill a group under concurrent approvals.

## E02 — Individual support and progress plans

**Actors/owner:** assigned teacher, specialist, approver, verified family / Progress support. Plan: draft → reviewed → active → review_due → revised/completed/closed.

Record agreed objectives, responsible staff, accommodations, selected observations, evidence, review date and separately approved family summary. Restricted assessment/counselling evidence remains in the appropriate restricted owner with a permitted reference, not copied into teacher-wide notes.

Changes of teacher/placement trigger handover review; current access is not inherited solely because someone taught the student previously. Withdrawal/transfer creates a selected authority-reviewed summary and closure tasks.

**Acceptance:** review reminders have an owner; family summary exposes only selected published content; support-plan access is purpose-bound; duplicate/replayed reminders do not imply multiple new plans.

## E03 — Advanced workforce and leave

**Actors/owner:** staff, HR, manager, academic planner / Workforce. Employment: proposed → verified → approved → scheduled/active → suspended/ended. Contracts and pay/leave terms are effective-dated.

Leave: draft → submitted → reviewed → approved/rejected → taken/cancelled/corrected. Check policy/version, balance, competing dates, coverage and authority. Approved leave creates substitution/task review; it does not silently suspend unrelated memberships. Accruals, unpaid leave, carryover, encashment and backdated correction need market/employment rules.

Assets/checklists track assigned devices, keys, documents and return evidence. Rehire creates a new participation period, reviews current roles and never blindly restores old grants.

**Acceptance:** concurrent approvals cannot overspend a policy-limited leave balance; changing policy preserves past approved terms; leave cancellation updates coverage tasks; termination effective immediately revokes required access despite open handover tasks.

## E04 — Payroll, disbursement and corrections

**Actors/owner:** payroll preparer, independent approver, payment operator / Payroll. Dependencies: Workforce, entity/pay rule versions, restricted permissions and chosen disbursement handoff.

1. Freeze period inputs: effective contract, attendance/leave effects if approved, allowances, deductions, arrears and statutory rules.
2. Produce draft run with employee/source breakdown; validate gross, deductions, net and employer liabilities.
3. Resolve missing bank/identity data and exceptions; independently approve the exact version.
4. Generate restricted payslips and disbursement batch under distinct authority. Submission is not payment success.
5. Track accepted/pending/succeeded/failed/unknown employee-level outcomes; reconcile bank evidence.
6. Close the run; off-cycle/reversal adjustments reference original items and update reporting without overwriting issued payslips.

Run: draft → validated → approved → disbursing → reconciled → closed, with failed/partial/unknown outcomes as explicit line-level states. Bank account changes require verification and separate approval. Retry only unresolved items with stable keys; an unknown payment must be investigated before a replacement.

**Acceptance:** duplicate run/disbursement cannot pay twice; terminated employee final pay follows approved policy; employee self-service exposes their own approved payslip only; payroll export/download is confidential and audited.

## E05 — Accounting and financial consolidation

**Actors/owner:** accountant, controller, auditor / Accounting. Set entity/currency chart, fiscal periods and source posting mappings before ingestion.

Source transaction → validated mapping/version → balanced draft journal → approved/posted → reconciliation → period close. Duplicate source/version posts once; corrections use reversal and replacement or an approved adjusting journal. Suspense accounts have owned cases and aging reports. Missing mapping does not silently drop school money.

Period: open → closing_review → closed; reopening requires approved reason/authority. Receivable/payable/control account totals reconcile to domain sources. Supplier payment execution requires a separate approved Payments/disbursement extension; student collection records are not repurposed to pay suppliers.

Consolidation references entity-approved periods and reporting currency. FX rate source/date, inter-entity clearing, eliminations and minority/legal structure treatment require explicit accounting policy. Until selected, group finance reports sum compatible measures with currency labels and do not claim consolidated statutory statements.

**Acceptance:** debits equal credits within valid entity/currency treatment; no closed-period silent edits; changed mapping cannot rewrite posted history; group academic authority does not imply group financial approval.

## E06 — Procurement, supplier risk and inventory commerce

**Actors/owners:** requester, approver, receiver, store, finance / Procurement and Inventory.

Supplier onboarding → verification → approved/held/retired. Separate supplier contact edits from sensitive bank/payment instruction changes. Requisition → budget approval → order issued → partial/full receipt → quantity/quality discrepancy → invoice match → payable handoff. Cancel remaining order quantities without pretending received goods vanished.

Stock: receive → quarantine/available → reserve → fulfil/issue/loan/sell → return → inspect → restock/damaged/dispose. Define SKU, units/conversions, serial/lot/expiry where needed, location and valuation policy if accounting is integrated. Inventory count creates a reviewed variance adjustment; cached quantity is not a second ledger.

Store sale: cart → price/eligibility checked → reservation with expiry → payment confirmed or approved credit obligation → fulfilment → return/refund review. Price/tax/discount version fixed to the approved order. Online provider success after reservation expiry creates a reconciliation/alternative-fulfilment case, not stock overselling.

**Acceptance:** purchasing, receiving and invoice approval duties are separable; negative stock requires explicit approved backorder model; partial return/refund cannot exceed fulfilled/paid amounts; expired/damaged items cannot be silently sold.

## E07 — Library and resource lending

Title/edition/copy registration → available hold → pickup/check-out → renewal → overdue follow-up → return/condition review → closed. Lost → investigation → found/replacement/fine decision. Student and staff borrowers have dated eligibility.

Rules cover loan caps, due dates across holidays, holds, renewal conflicts, lost book later returned and waiver authority. Fines are requests to Fees with source identity and resulting charge status; if Fees is absent, retain an explicit external/manual handoff. Record issue loans separately from a sale.

**Acceptance:** one active possession per copy; a hold expiry releases capacity; duplicate overdue job produces no duplicate fine; borrower departure queues return tasks without erasing the loan.

## E08 — Transport and pickup handover

**Actors/owner:** transport administrator, dispatcher, driver/attendant, approved pickup authority / Transport.

Version route/stops → verify vehicle/driver/attendant availability and capacity → dated service application → approve assignment → create trip → confirm actual vehicle/staff and roster → boarding events → stop/handover events → trip close/reconciliation. Return trips are separate occurrences.

Handle substitute vehicle, breakdown, cancelled trip, student absent, wrong stop, unexpected rider, route change, GPS outage, duplicate scan, missing alighting and unverified pickup. Record actor/time/source and safe exception instructions; never infer a child was handed over from GPS proximity alone. A debt suspension affects future dated participation only after reviewed alternative arrangements.

**Acceptance:** trip cannot falsely close with unaccounted participants; active roster remains available through approved contingency; tracking only visible to assigned/verified recipients; pickup authority is checked independently of payer/guardian portal status.

## E09 — Boarding, leave and meals

Boarding: application → approved bed allocation → check-in → daily rollcall → leave requested → authority/transport review → departure → expected return → returned/overdue → check-out and asset/fee reconciliation. Conflicts, room moves, late returns, sickness and unavailable guardians create owned cases. Current residents are never automatically removed by a debt job.

Meals: approved menu/dietary safety snapshot → service allocation/order → cutoff changes → kitchen quantity review → fulfilment → exception/cancellation adjustment. Allergy instruction changes propagate urgently and require acknowledgement by relevant staff. Inventory integration is optional; no fabricated automatic ingredient accounting without a defined recipe/unit model.

**Acceptance:** no overlapping bed allocation; authorised leave is not automatically general attendance present; safe meal alternatives and incident escalation are school-approved; cutoff/proration rules determine charges without retroactive silent edits.

## E10 — Health, safeguarding and emergency access

**Actors/owner:** authorised health specialist, operational care staff, verified consenting authority / Health; safeguarding cases use their restricted case owner.

Verified care instruction → review/approval → effective operational summary → staff acknowledgement → review/expiry. Incident → triage under school procedure → care/contact evidence → escalation → follow-up → closed. Record instruction source and correction history; no automated diagnosis or clinical advice is implied.

Emergency access is a distinct policy: defined eligible role, strong authentication when feasible, case/reason, narrowly scoped record, short duration and post-event independent review. It never overrides tenant isolation and is not a generic owner switch. Emergency contacts, medical consent authority and guardianship may differ.

**Acceptance:** clinical/support notes do not enter general events or public reports; emergency access is detectable and reviewable; outdated instructions are labelled and routed for verification; outage procedure includes secure available instructions and manual incident capture.

## E11 — Enterprise SSO and identity lifecycle

Connection requested → verify tenant/IdP authority → configure issuer/metadata and scoped mapping → test limited identities → approve → active → rotating/disabled. JIT provisioning creates only pre-approved minimal membership; directory group mapping cannot grant outside configured ceiling.

Deprovisioning ends authorised memberships/assignments under controlled source authority; do not delete historical authors. Linking a new issuer/subject or moving domains requires identity verification. Staff can also be guardians; removing employment directory access must preserve separately verified guardian login/recovery through an allowed identity path.

**Acceptance:** IdP outage has a verified owner recovery path; claimed email is not identity proof; bad role mapping can be rolled back with audit; key/metadata rotation does not disable unrelated tenants.

## E12 — Group governance, transfers and enterprise integrations

Group reporting requires explicit organisation grants and owner-approved metric definitions. Schools can have different years, boards, currencies and timezones; comparisons disclose incompatible periods and definitions. Shared staff have independent dated assignments, not blanket group access.

Internal transfer coordinates source/destination approvals, capacity and effective enrolments; entity debt/credits are separate reviewed clearing workflows. External transfer uses selected recipient-verified packages with retention/expiry and import review. Same child in two unrelated tenants has local profiles; shared login does not merge records.

ERP connector: agreed record/field authority → mapping dry run → initial reconcile → controlled incremental sync → exception review → rotation/recovery → sunset/export. Add explicit provider sandbox/certification, credential rotation and source outage/revocation limits per connector.

**Acceptance:** school leaves a group without retaining group-only access; conflicting calendars don't cause false progression; external import cannot browse source tenant; old connector payload cannot overwrite newer approved data.

## E13 — Optional offline capability and advanced scale

Offline writes are a separately scoped future feature, not assumed for R1 or all devices. Choose permitted records, trusted-device enrollment, encrypted bounded local storage, expiry/remote revocation exposure, conflict rules and sync authority. Attendance drafts may be eligible; money approval, guardian verification and sensitive exports are online-only by default.

Draft locally → reconnect → current identity/permission/capability check → validate source/version → commit/reject/conflict → secure local cleanup. The UI distinguishes saved-on-device from accepted-by-school. A revoked teacher's stale offline draft does not auto-submit as currently authorised.

Multi-region or service extraction needs measured triggers, tenant routing/residency, object/identity/queue recovery, deployment/version compatibility and disaster failover. No cross-region split-brain financial posting or shared all-tenant bypass is permitted.

**Acceptance:** clock skew and duplicate sync cannot duplicate attendance; conflict review retains both source drafts; offline loss exposure is bounded; failover preserves idempotency and tenant isolation.

## Final-phase completion

The target platform is complete only when each selected module satisfies its flow, contracts, permission/retention matrix, dependencies, run-off behaviour, migration and operating evidence. Features excluded from the commercial target must be explicitly marked excluded with rationale; a later delivery stage is not a substitute for defining its behaviour.
