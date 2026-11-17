# 08 — Commercial plans, arrears and service restrictions

Version 1.0 · 12 October 2026 · Proposed end-state policy specification

## Three independent payment relationships

| Relationship | Debtor / creditor | Affected decisions | Never automatically changes |
|---|---|---|---|
| Platform subscription | School organisation / platform | Purchased module capabilities, quotas and commercial lifecycle | Guardian authority, student enrolment, school fee balance |
| Student tuition or school charges | Named responsible payer / school entity | Reminder, dispute, instalment and approved service eligibility | Tenant subscription or staff module entitlement |
| Optional service/order | Contracted payer / school or supplier | Future transport, meals, boarding, materials or optional learning purchase | Unrelated child's access or entire family login |

**Planning default:** a parent owing fees does not disable a module for the school and does not disable the parent's account. Student debt is scoped to an obligation and approved service contract. Account suspension is a security/identity decision, not a collections shortcut.

This document defines recommended product behaviour. Local withholding/service rules and contract wording must be validated for the chosen market before any stricter policy is enabled. No jurisdiction-specific entitlement or withholding rule is asserted here.

## Commercial records and relationship model

`plan_version → plan_capabilities + price_components`; `billing_account → subscription_contract → subscription_items`; each item references a plan version, tenant and optional school scope. Effective contract items produce dated entitlement grants. Platform invoices reference immutable contract/usage snapshots, not current editable plan prices.

Separate subscription commercial state, invoice collection state and capability state. A failed card attempt can leave a paid annual subscription active. An invoice dispute is not automatically delinquency. Contract cancellation is different from deleting the tenant.

Records needed: billing_accounts, plan_versions, capability_definitions, price_components, subscription_contracts, subscription_items, entitlement_grants, usage_events, usage_daily_snapshots, platform_invoices, platform_invoice_lines, platform_payments, credits, collection_attempts, commercial_cases, lifecycle_transitions and closure_requests. School student payments never enter these tables.

## Proposed package catalogue — no prices committed

| Package | Capabilities | Explicit boundary |
|---|---|---|
| Operational Core | Tenant/school setup, identity/access, registry, academic structure, basic workforce, audit, migration/export and basic operational reports | Does not imply Fees, Assessment or paid messaging |
| Finance | Fees, Payments, receipts, settlement reconciliation and finance reports | Requires Core or agreed minimal registry; not a full general ledger |
| Academic Experience | Attendance, Assessment, Progress support, published reports and family academic views | Core required; Learning is a separate add-on |
| Family Service | Communication, Parent service, meetings and intentions | Verified child/guardian registry required; external channel usage separate |
| Presence | Website, Media and public forms; Admissions add-on | Foundation-lite for governance; full operational modules optional |
| Learning | Resources, assignments, submissions and feedback | Academic structure/assignments required, not Assessment |
| Operational add-ons | Procurement/Inventory, Library, Transport, Boarding, Meals, Health | Each uses its declared dependency set |
| Enterprise add-ons | Group reporting/transfers, SSO, specific integrations, Payroll, Accounting | Selected contracts and operational readiness required |

Packages are sales bundles of capabilities, not a second permission system. A package cannot remove a hard dependency. Maintain a price/entitlement comparison table per approved plan version; names and prices require commercial approval. Foundation-lite contains only tenant governance, scoped identities, storage controls, audit and minimal prospect/contact records; it does not expose school student registry capabilities without a purchase.

## Billing and quota definitions

Proposed defaults to approve in the contract:

- Active-student meter: distinct tenant student IDs with billable active enrolment on a date; draft applicants, ended alumni and explicit nonbillable trial records excluded. Parallel enrolments count once at tenant scope. School-scoped items count within that school, and the contract states whether group transfers may be counted in multiple scoped items.
- Billable student band: maximum daily active count during the billing period, sampled against that period's pinned organisation timezone. No rounding up by logins. Corrections after invoice issuance create adjustments, not snapshot rewrites.
- School/campus meter: defined operating entities, not arbitrary archived row count. Vehicles/boarders count active billable service records under equally explicit date rules.
- Storage meter: retained original/derived billable object bytes; backup replicas and provider internals excluded unless contracted. Quarantine, retained historical assets and failed uploads need defined inclusion/expiry.
- Messages: separately meter provider-accepted transmissions by channel and billable segments/units; duplicates, failures, retries and refunds follow channel contracts. One notification is not necessarily one provider unit.
- API/integration volume: use bounded requests/jobs, not a quota that can halt verified financial provider events or urgent revocation.

Show usage, period, band, expected next charge and overage estimate before purchases. Near-limit and exceeded-limit notifications go to commercial administrators, not children. Quota exhaustion blocks eligible new uploads or bulk optional sends; it never prevents reading existing records, completing payment reconciliation or reporting an incident. Provide approved emergency/continuity allocation and account for its cost separately.

Upgrade: preview affected scopes, dependency additions, price, proration and effective date → authorised purchase → payment/credit approval → grant activation. Downgrade: dependency/workflow preview → scheduled effective date → selected capability restriction → retained history. No silent automatic plan migration at renewal; publish changes and retain accepted terms.

Cancellation, annual renewal, trial expiry, tax/currency handling, discount stacking, credit notes, overage approval and refund policy each require a versioned commercial rule. Subscription chargebacks open a commercial risk case; tenant deletion is never a payment-provider callback side effect.

## School subscription nonpayment lifecycle

| State | Entry | Product behaviour | Exit |
|---|---|---|---|
| Trial | Approved trial, fixed dates/limits | Trial capabilities; no assumed autocharge without agreed authority | Purchase or expiry review |
| Active | Valid entitlement period | Purchased actions and limits | Renewal, cancellation or delinquency event |
| Grace | Undisputed invoice overdue beyond approved trigger | Existing purchased workflows continue; administrators receive warnings; restrict unapproved expansion/overages | Verified payment, approved extension or restricted state |
| Restricted continuity | Grace ended after notice and reviewed transition | Capability-specific restrictions below; preserve closure, security, export and approved safety procedures | Verified payment/reviewed reactivation or archive |
| Archived | Service run-off/handover complete, archive terms effective | Authorised history/export, billing resolution; only explicitly necessary reconciliation/security writes | Reactivation or retention expiry/closure |
| Closure pending | Cancellation/closure approved | Finish export, revoke integrations, settle open obligations and apply holds | Closed after review |
| Closed | Closure evidence accepted | No ordinary service; retained records only under approved policy | Recovery only under retained-data contract |

Grace duration, warning cadence, archive/export availability and retention dates are decisions, not implied deadlines. Security quarantine is a separate incident state with scoped containment and recovery; it can override ordinary continuity where necessary.

### Capability matrix when the school does not pay the platform

`Continue` below means within approved continuity window and existing scope. `Run-off` means complete or hand over existing obligations; it does not permit indefinite expansion. All access still requires current permission and relationships.

| Area | Grace | Restricted continuity | Archived |
|---|---|---|---|
| Login, MFA, revocation, security and owner recovery | Continue | Continue | Authorised archive/closure access only |
| Registry/history/guardian restrictions | Continue | Read/export; allow necessary identity/authority corrections; no bulk new admissions | Read/export; security/authority restriction updates |
| Attendance and health/safety workflows | Continue | Existing roster continuity until an approved operating handover; no automatic mid-day stop | Historical access; school must have an alternate operating process |
| Fees/Payments | Continue | View/pay existing charges, receive late webhooks, receipts, dispute/refund/reconcile; block new fee schedule/batch expansion | Approved settlement/refund run-off or handover, with provider obligations preserved |
| Published results/documents | Continue | Read/download; block new assessment cycles; finish approved in-flight publication under run-off authority | Retained published history; no new cycles |
| Learning | Continue | Existing submission/feedback run-off to communicated cutoff; block new assignments/cohorts | Retained authorised materials/history under terms |
| Communication/parent cases | Continue within quota | Security/safety/transaction notices and existing cases; optional bulk campaigns blocked | Closure/security notices and retained cases only |
| Admissions/website/media | Continue | Block new offers/publications; stop public forms with a clear alternate contact; existing public content under paid hosting continuity terms | Remove/redirect hosting on notified schedule; retain export and consent-removal ability |
| Transport/boarding/meals | Continue | Existing participants and active trips/residents continue to reviewed handover; block new sales/allocations | History and approved final reconciliation; no active operation represented as supported |
| Inventory/library/procurement | Continue | Fulfil/cancel existing orders, receive committed deliveries, process returns/recover loans; no new purchasing/sales commitments | Read/export and approved closure records |
| Payroll/accounting | Continue | Finish authorised current run/period, reconcile/adjust; block new periods unless continuity exception | Historical export and explicit final corrections |
| Integrations/reporting | Continue | Required reconciliation, security, authority updates and export continue; growth sync and optional heavy reports restricted | Closure/reconciliation only; revoked integrations remain revoked |

Archived capability never means every background job blindly stops. Receive and durably record already authorised external financial outcomes, reconcile, and stop initiating new purchases. Store run-off scope, expiry, approver and outstanding tasks. If a run-off deadline arrives with unresolved money/safety obligations, escalate to a human-owned case and extend/handover explicitly.

Pre-existing approved instalment obligations or committed service charges may complete under a bounded run-off grant when the contract already establishes that liability. This is not permission to create new schedules, expand cohorts or invent charges after restriction. Preview and record exactly which scheduled occurrences are eligible.

## Parent arrears decision flow

Payer balance becomes overdue → recheck eligible outstanding amount → exclude disputed/stayed amounts and valid instalment periods → notify authorised responsible payer → offer correction/dispute/support path → reviewed service-specific action if configured → restore eligibility after verified cure.

`payer_obligations` allocate responsibility to named payer parties; guardian relationship alone does not make someone liable. Shared family balances need deliberate authorisation; do not reveal another child's debt or a former partner's confidential payment details. Payments may allocate across eligible obligations only with explicit payer instruction/authority.

| Capability/service | Default when parent owes tuition | Optional approved restriction |
|---|---|---|
| Login, account recovery, verified contact and guardian changes | Available | Security restrictions independent of debt |
| View balance, receipts, pay, dispute or request instalments | Available | Never block the route to resolving debt |
| Safety notices, attendance, approved care instructions and incident reporting | Available according to normal access | No automated debt restriction |
| Published academic results, issued documents and ordinary academic access | Available according to normal access | Any withholding must be a separately validated explicit policy; disabled by default |
| Parent cases and grievance contact | Available | No automated debt restriction |
| Re-enrolment application | Can submit and review debt resolution | Final seat confirmation may require reviewed contractual conditions; do not silently withdraw current placement |
| Optional book/uniform sales | Existing order/return evidence remains available | Require payment before a new reservation/fulfilment under order terms |
| Optional transport | Existing trip and safety responsibilities remain | Reviewed future service suspension with effective date, notice, acknowledgements and alternate handover |
| Optional boarding | Current resident's safety/care continues | No automatic lockout/eviction; approved transition plan required |
| Optional meals | Existing safety commitments continue | Future optional orders may require prepayment; essential provision policy explicitly evaluated |
| Optional paid learning club/activity | Existing record retained | Future registration may require payment; no school-wide Learning shutdown |
| Sibling/other guardian | Their normal authorised access remains | No inherited punishment or implicit family-wide freeze |

Debt restriction state: `eligible → review_pending → notice_pending → scheduled → restricted → restoration_pending → eligible`, with `disputed/on_hold` as separate reasoned holds. Store affected student/service/contract, eligible amount, policy version, reason, approver, notice evidence, effective date and review/expiry. An approval cannot override protected safety/security capabilities.

At the effective date re-evaluate balance and holds. Payment intent creation, cheque receipt or pending bank match is not verified cure; discretionary temporary access is a dated approved exception. Partial payment/overpayment/concession uses current agreed threshold. Reversal or chargeback reopens review rather than instantly suspending a child mid-service. Backdated debt changes never apply retroactive access denial.

Restoration clears only debt restrictions whose condition is satisfied; it does not reactivate revoked guardianship, expired assignments, removed modules or security quarantine. Inform all operational owners of restored eligibility and retain the restriction history.

## Acceptance examples

1. Parent owes tuition: can log in, view published child data, pay and dispute; school Attendance/Assessment still operate.
2. School owes platform invoice: billing administrator can pay; existing student payments/webhooks and refunds continue; optional new bulk marketing is blocked after grace.
3. Child has transport arrears while aboard a bus: no removal from the active trip; any future suspension follows reviewed handover.
4. Guardian pays but their authority was revoked: debt can be resolved through an approved payer flow without restoring child-data access.
5. Two siblings, one disputed charge: unrelated sibling service remains unchanged; collection excludes held amount.
6. Archived tenant receives a late successful payment: record, reconcile and receipt under run-off authority; no automatic full subscription reactivation.
7. School pays overdue subscription twice: one commercial payment effect per source; credit/overpayment treatment is visible; capability restoration runs once.
