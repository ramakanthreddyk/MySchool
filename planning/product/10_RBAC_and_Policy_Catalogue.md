# 10 — RBAC, relationships and policy catalogue

## Access decision model

For a human command, allow only when every applicable check passes:

`valid identity/session AND active membership AND tenant-owned resource AND action grant within typed scope AND required relationship AND field sensitivity clearance AND valid workflow/approval conditions AND effective capability AND service eligibility when relevant AND no applicable hard denial`.

Service eligibility applies only to the specific optional service action; it is not a global unpaid-parent check. Collection/payment/dispute and protected safety/security paths do not inherit a debt denial. Entitlement/history/run-off rules are specified in document 08.

The membership formula applies to protected school records, not every endpoint. Login/recovery and global membership discovery use verified identity-specific rules. Invitation acceptance uses a valid scoped expiring invitation. Public forms and document verification use narrowly defined anonymous/token policies and current public capability; public website reads use approved public projections only. A third-party payer without a portal account may use a bounded verified obligation token that reveals no unrelated student/family data. None of these exceptions grants general tenant access.

Role permission and scope must come from the same qualifying binding or a documented equivalent policy. Do not combine a broad scope from a reader role with a write permission from a narrow cashier role. Multiple eligible bindings may independently authorise the action; each still passes its relationship and restrictions.

Relationships do not replace permission: being a teacher of a class qualifies the scope but does not automatically grant refund approval. Conversely, role `teacher` without a current assignment does not grant all students.

## Permission families and action vocabulary

Use resource-specific action keys. View-list, detail, confidential-field view, attachment download, export, create, edit, submit, approve, publish, apply, correct, void, refund, reconcile, configure and delegate are separate capabilities when risks differ.

| Family | Required permission examples | Scope / constraints |
|---|---|---|
| Governance | tenant.configure, school.configure, owner.transfer, campus.close | Tenant or assigned school; owner transfer independently verified |
| Identity/access | membership.invite, membership.suspend, role.define, role.assign, delegation.issue, access.preview | Grant ceiling, effective dates, MFA and immutable audit |
| Students/guardians | student.view, student.edit, student.export, student.merge.request, student.merge.approve, guardian.verify, guardian.restrict | Assigned school/record; verification evidence separately restricted |
| Enrolment | enrolment.request, enrolment.approve, enrolment.apply, enrolment.correct, transfer.approve | Destination/source authority, capacity and version |
| Workforce | employment.view, employment.edit, employment.end, assignment.manage, leave.approve | Employment scope; salary excluded unless explicit |
| Attendance | attendance.view, attendance.mark, attendance.submit, attendance.correct, attendance.lock | Current assignment/session; correction policy |
| Assessment/progress | assessment.enter, assessment.moderate, assessment.approve, assessment.publish, progression.approve, support.note.view | Assigned subject/student; confidential notes separate |
| Finance | fee.charge, concession.request, concession.approve, payment.record, payment.allocate, refund.request, refund.approve, settlement.reconcile, period.close | Entity/currency/amount ceilings; independent approval |
| Documents | document.preview, document.issue, document.download, document.void, template.approve | Source publication and document sensitivity |
| Communication/service | notice.draft, notice.send, notice.approve, case.assign, case.respond, case.internal.view | Approved recipient/purpose/assigned case |
| Learning/media | assignment.publish, submission.review, media.upload, media.view_private, media.publish_public, consent.record | Teaching audience, asset scope and current consent |
| Website/admissions | website.edit, website.publish, domain.manage, application.review, offer.approve | School/public content authority; applicant evidence restricted |
| Operations | stock.issue, stock.adjust, purchase.approve, loan.manage, route.dispatch, trip.view, boarding.leave.approve, meal.fulfil | Store/route/boarding/assigned tasks; amount/capacity limits |
| Health/payroll/accounting | health.instructions.view, health.note.view, health.emergency_access, salary.view, payroll.approve, journal.post | Purpose, confidential clearance, entity and independent review |
| Reporting/integration | report.run, report.export, connector.configure, sync.review, transfer_package.approve | Approved datasets/source/destination; no unrestricted admin connector |
| Commercial/platform | subscription.manage, usage.view, plan.change, support_session.approve | Commercial administrators; not child-data permission |

Later field-level catalogue must map every private field and export column to its permitted audience. Permission bundles are versioned; adding a new sensitive permission does not silently grant it to all existing roles.

## Role templates and incompatible duties

| Template | Intended grants | Required exclusions / conditions |
|---|---|---|
| Organisation owner | Governance, commercial and bounded role administration | No implicit health/salary access; cannot approve outside delegated financial authority |
| School administrator | School configuration, staff invitations, operational oversight | No sibling schools; no salary/clinical notes by default |
| Principal/academic head | Academic review, publication/progression, assigned school oversight | Finance/HR approvals only through additional explicit grants |
| Registrar/admissions officer | Registry, verified guardian workflow, application handling | No clinical notes, salary or refunds |
| Class teacher | Current class register, selected progress and published student context | No unrelated class finance; subject-only teacher has narrower assignments |
| Subject teacher/substitute | Assigned subject/groups/limited handover | Effective period; not full class or former-teacher identity |
| Cashier | Collections, receipts, allocation, daily cashier close | No self-approved concession/refund; cannot alter merchant account |
| Finance controller | Fee configuration, reconciliation, bounded approvals | Requester conflict and amount/entity ceiling |
| HR officer | Employment/leave and departures | Salary viewing/calculation requires explicit payroll role |
| Payroll processor/approver | Pay input or independent run review | Different duties; payment destination changes reviewed |
| Store/procurement/library operator | Assigned locations/orders/loans | Minimal contact/student eligibility; supplier bank changes separately approved |
| Transport dispatcher/driver | Assigned route/trip roster and safe contact | Driver sees only current necessary manifest; tracking cannot expose all children |
| Warden/meal operator | Resident/meal service and necessary safety instructions | No unrestricted health notes or academic/finance history |
| Nurse/counsellor/specialist | Assigned approved care/support scope | Separate restricted-note clearance; purpose and access logging |
| Communications/content editor | Draft notices/pages/media within scope | Sending/publication approval separate where required |
| Guardian | Verified child-specific published views and approved actions | Payer, pickup and medical-consent authority independent |
| Student | Self-facing age/policy-eligible published learning context | No guardian evidence, household finance or internal notes by default |
| Auditor | Granted read datasets/evidence | Export independent; no mutation |
| Platform support | Approved time-bound purpose/tenant/action scope | No invisible impersonation; customer context and actor distinguishable |
| Platform commercial operator | Plan catalogue, contracts, platform invoices and commercial cases | Separate internal operator authority; no implicit school record access or school fee edits |
| Platform security/operations operator | Incident containment, service health and controlled recovery | Least-privilege infrastructure actions, approved data access and immutable operator evidence |
| Integration/worker principal | Named service actions and records | Not human role inheritance; no general all-tenant bypass |

Conflicts to model: refund requester/approver, concession requester/approver, mark author/final publication where required, supplier bank changer/payment approver, payroll preparer/approver and role-grant author/required independent reviewer. A person holding several roles still cannot approve their own prohibited action.

Small-school exceptions name an independent external reviewer or documented compensating review and amount limits. They cannot waive tenant isolation, guardian restrictions or confidentiality. Record exception scope, reason, expiry and review owner.

## Typed scope catalogue

Organisation, school, campus, accounting entity, programme/year, section, subject/group assignment, student, case, stock location, route/trip, boarding unit, document/asset and workflow task. Each binding has a validated resource reference, inheritance rule and effective period.

School scope can include campuses under that school where the permission defines inheritance. Accounting entity scope does not automatically grant school academic records. Section scope does not include all student history, other programmes or unrelated financial records. A transferred student can remain visible for the teacher's historical authored work while current child contact/access ends; define history view separately.

## Relationship and authority matrix

| Relationship | Evidence | Can authorise only |
|---|---|---|
| Guardian-child access | Verified link and active grant | Selected published child data/actions |
| Payer obligation | Reviewed responsibility/contract | Own invoices/payment/dispute context, not automatic academic access |
| Pickup authority | Verified dated approved permission | Relevant pickup/handover confirmation, not guardian portal |
| Emergency contact | Current verified contact preference | Contact in permitted emergency workflow |
| Medical consent authority | Verified policy-specific authority | Specified care/consent process |
| Teacher assignment | Effective employment/visiting status and teaching target | Assigned academic actions and minimal current contact |
| Case/care assignment | Active purpose-specific specialist assignment | Assigned case fields with appropriate sensitivity |
| Route/boarding/service assignment | Dated participant and operator responsibility | Necessary current service/safety records |
| Delegation | Issuer ceiling, delegate identity, dates and tasks | Subset of delegable actions; no further delegation by default |
| Support approval | Verified requesting authority and approved purpose | Selected actions/fields during bounded support session |

## Policy changes, authentication and explanations

Draft policy → impact preview → approval → effective version → enforcement → periodic review. Preview affected people, jobs and services; notify owners of access loss. Cached policy keys include tenant, membership, relationship, resource and policy versions. Invalidating access cannot wait for report projection refresh.

Require recent strong authentication for owner transfer, merchant/bank/SSO changes, highly sensitive export, privileged role grant and approved support access. SSO login is not membership approval; SSO outage has verified non-SSO owner recovery and protected emergency access, not an undocumented bypass.

Denied access returns a safe reason code. `explain_access` exposes applicable permitted scope and policy reasons without revealing forbidden record existence. Cross-tenant IDs are uniformly undisclosed. Access requests route to an authorised reviewer; they never grant access by merely submitting a request.

Critical commands must guard the interval between permission validation and commit. Define a consistent transactional lock/version check for authority, entitlement, approval content, current balance and capacity as applicable. Concurrent last-owner removals, role-ceiling edits, guardian revocation and refund approvals cannot both pass stale checks. Once a valid financial effect is committed, later revocation does not erase it; subsequent corrections require a new authorised command.

## Service principals, queued jobs and webhooks

Human-initiated discretionary export/send jobs capture requested purpose and actor context and re-authorise before execution/download. Revoked actors lose that discretionary operation unless responsibility is explicitly handed over.

Already authorised domain obligations—verified payment events, settlement/refund outcomes, required restriction propagation—run under tightly scoped service principals with stored source/workflow authority and current run-off rules. A cashier leaving must not make the school's provider webhook impossible to process. A worker never invents tenant context from unchecked event payload.

Permission/entitlement denial, transient provider failure, invalid state and malformed input have distinct operational classifications. Only retry transient failures automatically; manual override is an audited authorised command.

## RBAC acceptance obligations

Test every allow with nearest-scope deny: other tenant, school, class, subject, entity, child, field, time or state. Cover multiple-role scope mixing, last owner, self-approval, stale token, substitute expiry, family dispute, archived capability, child debt and support expiry. Verify list/count/search/download/report/notification paths alongside normal commands.
