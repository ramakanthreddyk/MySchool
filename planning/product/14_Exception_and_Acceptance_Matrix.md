# 14 — Exception coverage and acceptance matrix

This is a risk-based planning inventory, not proof that tests have run and not a claim that every future case is known. Every new module, jurisdiction, provider or customer workflow adds scenarios through the same review process. IDs provide traceability to feature issues and readiness evidence.

For each scenario record setup, actor/principal, tenant/scope, starting version/state, concurrent/external trigger, expected result, forbidden result, evidence and reviewer. Distinguish domain rejection, permission denial, retryable failure and unknown provider outcome.

## Identity, relations and RBAC

| ID | Case | Required result |
|---|---|---|
| X001 | Global user is staff in school A and guardian in school B | Independent scopes and purpose; neither relationship leaks the other school's data |
| X002 | User is member of two tenants | Switching validates membership; permissions never union across tenants |
| X003 | Shared/recycled phone or email | No automatic child/account linking; controlled verified recovery |
| X004 | Teacher binding has narrow write scope and broad read role | No permission/scope mixing into broad write |
| X005 | Parent dispute/custody restriction changes with jobs queued | New reads deny; pending notice/export re-authorises |
| X006 | Payer has no guardian grant | May resolve authorised invoice only; no academic/private child access |
| X007 | Guardian is not liable payer | No assumed debt or unrelated payer financial disclosure |
| X008 | Pickup/emergency contact differs from guardian | Only purpose-specific authority is available |
| X009 | Child reaches student account eligibility threshold | Verified activation; no automatic access to restricted family data |
| X010 | Last valid owner removed or sole owner loses access | Removal prevented; independently verified recovery |
| X011 | Admin changes role ceiling or approves own action | Escalation/self-approval denied; audit captures attempt where appropriate |
| X012 | Substitute assignment expires during session | Next protected request reflects expiry; history preserved |
| X013 | Support/emergency access expires | Further access denied and review evidence retained |
| X014 | Human revoked while discretionary export runs | Job/download denied unless explicitly handed over |
| X015 | Cashier leaves while provider event arrives | Scoped service principal processes already authorised money; cashier access remains revoked |
| X016 | Forged tenant context, guessed ID, search count or object path | Uniform denial/no existence leak across API, jobs, search and storage |

## Academic participation and people lifecycle

| ID | Case | Required result |
|---|---|---|
| X017 | Concurrent admission for last place | Capacity/reservation invariant; one winner or reviewed waitlist |
| X018 | Expired reservation followed by successful deposit | Reconciliation/alternative offer; no forced oversubscription |
| X019 | Duplicate student import/name match | Reviewed identity resolution, no automatic merge |
| X020 | Backdated placement changes recorded attendance | Explicit impact/correction review, original history preserved |
| X021 | Parallel programme versus accidental overlap | Approved parallel placement allowed; duplicate placement rejected |
| X022 | Transfer within tenant but between entities | Placement atomic; no silent credit/debt movement |
| X023 | External transfer package altered/replayed/wrong recipient | Integrity/recipient validation and idempotent reviewed import |
| X024 | Rollover applied twice or interrupted | Completed students not duplicated; failures visible and rerunnable |
| X025 | Result revaluation after progression applied | New reviewed decision/correction; no silent reversal |
| X026 | Graduation/withdrawal with balances/loans/open cases | Participation ends; owned closure tasks/history remain |
| X027 | Teacher terminated immediately, handover incomplete | Access revokes immediately; unresolved tasks assigned to owner |
| X028 | Rehire former employee | New dated participation; reviewed current grants, no blind restoration |
| X029 | Teacher/room/travel/elective timetable conflict | Validation reports conflict; no false published validity |
| X030 | Missing register, half day, cancelled session or holiday | Explicit state/category; no default present |
| X031 | Two teachers edit same attendance/marks | Version conflict with understandable recovery |
| X032 | Absent/exempt/missing mark and boundary rounding | Approved grading examples, no fabricated score |
| X033 | Published report corrected while old link exists | Old snapshot identified superseded; current permitted version available |
| X034 | Document rendering/number allocation interrupted | Stable issuance identity; no duplicate reference or silent success |
| X035 | Leap day, DST, future effective date or clock skew | School-local/date and UTC policies applied; no duplicate occurrence |

## School fees, provider money and parent arrears

| ID | Case | Required result |
|---|---|---|
| X036 | Parent owes tuition | Login/pay/dispute/safety/published default access remain; school modules stay active |
| X037 | Two children, one child's debt disputed | Held amount excluded; unrelated child unaffected |
| X038 | Valid instalment or approved concession posted | Current threshold/period used; stale reminders/restrictions suppressed |
| X039 | Parent pays while suspension notice scheduled | Effective-date balance recheck; cancel/review restriction |
| X040 | Payment pending or cheque uncleared | No false verified cure; explicit temporary exception if approved |
| X041 | Debt restriction scheduled while bus trip/resident active | Current safety responsibility continues; future handover reviewed |
| X042 | Partial payment, overpayment, unmatched transfer | Exact allocation and visible unapplied funds/case |
| X043 | Two concurrent allocations/refunds | Available funds/liability/refundable limits cannot be exceeded |
| X044 | Duplicate/out-of-order/late webhook or forged signature | Verify source; one monetary effect; reconcile unknown/order conflicts |
| X045 | User closes browser or redirect claims success | Provider verification decides status |
| X046 | Wrong merchant/entity/currency/amount | Quarantine/exception; no invented allocation |
| X047 | Refund submission times out or provider fails | Unknown/failed visible; source lookup before replacement |
| X048 | Chargeback after receipt and debt restoration | Compensating finance effects; reviewed debt state, no instant unsafe suspension |
| X049 | Schedule edited after charge/receipt | Posted history unchanged; approved adjustment/revision |
| X050 | Opening balances or cash deposits disagree | Go/no-go reconciliation case; no silent write-off |
| X051 | Receipt series collision/void/issuer entity change | Unique traceable series, no reuse; historical entity retained |
| X052 | Gateway success but no settlement or unexpected fees | Separate gross/net/fees and owned settlement exception |
| X053 | Closed period receives late transaction | Approved later-period adjustment/reopen policy and evidence |
| X054 | Multiple guardians pay same charge concurrently | No overallocation; excess money handled by policy |
| X055 | Protected academic document withholding requested | Disabled default; explicit validated policy decision required |

## Platform subscriptions and capabilities

| ID | Case | Required result |
|---|---|---|
| X056 | School subscription unpaid while parent pays fees | Independent commercial states; student money processed |
| X057 | School enters grace during school day | Approved continuity, warnings and no abrupt safety stop |
| X058 | Restricted tenant receives late refund/settlement/webhook | Run-off authority processes and reconciles; no new expansion |
| X059 | Disable Fees while liabilities/library fines exist | Dependency/closure preview; no cascade deletion or lost debt |
| X060 | Disable Media while Website references it | Remove/retain only permitted approved projection; consent removal still works |
| X061 | Archive module then repurchase next year | Revalidate current configuration and grants; preview catch-up |
| X062 | Storage/message quota exceeded | Eligible new nonessential work restricted; history/payments/safety continuity available |
| X063 | Same child has parallel enrolments/group transfer | Meter follows approved distinct/scoped counting rule |
| X064 | Upgrade/downgrade overlaps invoice or correction | Dated accepted plan version; immutable invoice evidence and adjustments |
| X065 | Subscription disputed/chargeback/repeated payment | Commercial case/credit treatment; no automatic tenant deletion |
| X066 | Security quarantine plus paid arrears cure | Payment cure does not undo security denial |
| X067 | Module exists only in another school's package | Tenant-wide roles cannot bypass school-scoped entitlement |

## Service, publication and optional operations

| ID | Case | Required result |
|---|---|---|
| X068 | Applicant/contact spam or malicious upload | Bounded enquiry/quarantine, no role/enrolment |
| X069 | Offer accepted twice, condition fails or deadline expires | One reviewed handoff, visible pending/expired outcome |
| X070 | Family-visible case versus confidential allegation | Restricted routing and field-level visibility; acknowledgement without leaked notes |
| X071 | Notice sent to changed household/failed channel | Current authority checked; delivery/read/acknowledgement distinct |
| X072 | Emergency notice with messaging quota/provider outage | Approved continuity route and escalation, not silent failure |
| X073 | Media consent expires/revoked/conflicting authorities | Withhold/remove controlled public versions, tracked cleanup |
| X074 | Reverting website resurrects revoked photo | Publication validity rechecked; revoked asset excluded |
| X075 | Resource edited after student submitted | Versioned instruction/evidence and explicit required action |
| X076 | Last copy/book stock requested by two people | Single loan/reservation; no oversell |
| X077 | Partial receipt, damaged/expired stock, count variance | Exact movement and reviewed quarantine/adjustment |
| X078 | Supplier bank changed before payment | Independent verification/approval, audit and no blind disbursement |
| X079 | Late online order payment after stock hold expires | Owned refund/alternative fulfilment case, no forced stock |
| X080 | GPS stale, wrong pickup person, missing alighting | Honest tracking state and safe explicit handover/escalation |
| X081 | Boarding leave overdue or meal allergy changes | Accountable safety escalation and current verified instruction |
| X082 | Sensitive health note requested by owner/teacher | Denied without explicit purpose/clearance; emergency path separately audited |
| X083 | Payroll partial/unknown disbursement, bank edit or rehire | Stable line keys, reviewed account change, no duplicate pay |
| X084 | Journal unbalanced/duplicate source/missing mapping | Reject or quarantine, one valid posting, owned suspense case |

## Integrations, recovery and final closure

| ID | Case | Required result |
|---|---|---|
| X085 | ERP deletes a source row or both systems edit | Owner policy, tombstone/lifecycle review and quarantine, no silent history loss |
| X086 | Source outage, invalid cursor, credential rotation | Scoped resumable sync, explicit freshness and revocation limits |
| X087 | SSO domain/issuer migration or deprovision staff-parent | Verified mapping; independently legitimate guardian access preserved |
| X088 | Group split/campus close/entity change | Reviewed migration/handover; no tenant_id rewrite or historical money rebranding |
| X089 | DB commit uncertain or worker dies during call | Stable idempotency/status reconciliation before retry |
| X090 | Restore predates payments, consent revocation or erasure | Reconcile external money and reapply current restrictions before reopening |
| X091 | Queue/outbox replay after restore | No duplicate external money/notices/documents; reconstruct safely |
| X092 | Object missing/orphaned/quarantine pending | Access blocked/explicit failure and recovery/cleanup |
| X093 | Noisy tenant or exam/fee burst | Fair bounded work and declared-load targets; critical outcomes protected |
| X094 | User loses access during report download | Current check; prior link exposure bounded by sensitivity policy |
| X095 | Offline draft sync after revocation/version change | Current authorisation and conflict review, not automatic acceptance |
| X096 | Schema/API/event mixed versions during release | Compatibility or safe rejected transition, monitored rollout |
| X097 | Tenant termination with refunds, residents or cases | Run-off/handover and export before closure, retained evidence |
| X098 | Legal hold/retention deadline and erasure request overlap | Category-specific approved hold/response, no silent universal delete |
| X099 | Export acknowledged but domain/provider account not handed over | Closure remains incomplete with owned vendor tasks |
| X100 | Disaster failover produces two writers | Fence ownership, no split-brain money/placement, verified reconciliation |

## Review and completion rule

For each release include all applicable scenarios and its module-specific variants. Give isolation, safety, money and confidential-data scenarios highest severity. Review interactions, not only individual modules: minimum combinations are role + relationship + entitlement + workflow state + debt policy + provider outage.

Evidence register fields: scenario ID, feature/flow IDs, approved decision versions, validation method, observed result, evidence link, reviewer/date and unresolved defect/exception. Planning review checks scenario completeness; implementation readiness later requires actual observed evidence.
