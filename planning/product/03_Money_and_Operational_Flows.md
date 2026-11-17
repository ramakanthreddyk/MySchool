# 03 — Money and operational flows

## Financial boundary

**Proposed R1 scope:** student receivables, collection, receipts, refunds, settlement reconciliation and auditable exports. Full general ledger, statutory tax reporting, supplier payment execution and payroll are deferred. Fee reports must not claim to be audited accounts. An accountant must validate financial treatment for the pilot before financial development.

Fees owns obligations and adjustments. Payments owns incoming money, allocations, refunds and settlement evidence. Accounting, when enabled, owns journals. Platform billing is separate from all school finances.

## M01 — Fee configuration and charge issuance

**Actors:** finance administrator, approver, cashier with limited collection access. **Owner:** Fees.

1. Draft versioned schedules by entity, school/year, programme and approved eligibility rules.
2. Specify charge types, currency, due dates, instalments, concessions, rounding, cancellation and refundability rules.
3. Preview a batch against eligible enrolments, including exclusions and already generated charges.
4. Approve and issue charges. Batch identity plus student/schedule occurrence prevents duplicate issuance.
5. Expose a dated balance breakdown to authorised families; issue notices under contact rules.

States: schedule `draft → approved → active → retired`; charge `draft → posted`, then financial adjustments rather than overwrite. Display settlement/dispute status separately from posting state.

**Alternatives:** mid-year joining, withdrawal, repeat year, optional services, sibling concessions, partial eligibility periods and imported opening balances. Never infer proration or late fees without an approved rule.

**Acceptance:** rerunning a batch does not duplicate charges; changing a schedule does not rewrite posted amounts; entity/currency mismatches fail; balance can be reconstructed from posted history.

## M02 — Concessions, instalments and disputes

**Actors:** requester, independent authorised approver, finance controller. **Owner:** Fees.

Request → evidence review → approved/rejected → applied. Capture amount, affected charges, reason, effective date, authority limit and evidence visibility. Applying creates an immutable adjustment. Cancellation of an applied adjustment creates a compensating record.

Instalment agreements retain the original liability while defining due-date obligations. Disputes identify affected amounts and reminder suspension rules; they do not erase debt. Overlapping concessions require explicit stacking/maximum rules.

**Acceptance:** cashier cannot approve their own concession; amount/scope ceilings are enforced; notifications disclose no restricted hardship evidence; reminders follow current agreement/dispute state.

## M03 — Online and manual collection

**Online flow:** choose valid outstanding charges → create idempotent payment intent → redirect to provider → verify provider event → validate merchant, amount, currency and transaction identity → record confirmed money → allocate by approved policy → issue receipt.

Payment intent states: `created → pending → succeeded/failed/expired/cancelled`. Provider-specific transitions must handle late success after local expiry; never discard confirmed money because the browser session ended. A timeout or unknown outcome requires provider lookup before initiating a replacement transaction.

**Manual flow:** cashier selects cash/bank/cheque or agreed method → enters reference and evidence → records received/pending clearance status → approval when required → confirms money → allocates and receipts. Cheque promises are not cleared cash. Cash requires cashier closing and deposit reconciliation.

**Alternatives:** part payment, overpayment, unmatched payer, provider fees, wrong merchant, duplicate event, payment arriving after concession and asynchronous failure. Unapplied money remains visible in a controlled holding balance; do not fabricate a student match. Allocation/reallocation records preserve history.

**Acceptance:** changed payload under the same idempotency key conflicts; duplicate webhook has one effect; allocations cannot exceed available funds or valid liabilities; redirect cannot confirm payment; receipt numbering is unique and voided numbers remain traceable.

## M04 — Refund, reversal and chargeback

Refund request → independent approval → submitted → succeeded/failed/unknown. Validate refundable funds, previous refunds, charge treatment, entity, currency and provider limits. Reserve approved refundable amounts against concurrent requests.

Unknown provider outcome triggers reconciliation, not blind retry with a new key. Success updates financial records through explicit compensating effects. Refunding a payment does not automatically cancel a valid charge; the policy must state whether debt reopens or an adjustment is required.

Chargebacks and bank reversals create distinct cases and posting effects with dispute deadlines and evidence responsibilities. Manual refund evidence requires review. Corrections never remove an original receipt.

**Acceptance:** concurrent requests cannot exceed refundable money; provider failure does not show refunded; chargebacks appear in exception reports; a refund can be traced to approval, payment, receipt and resulting balance.

## M05 — Settlement, closing and financial export

1. Import/fetch provider settlement and bank evidence using stable source references.
2. Match gross collections, refunds, fees and net settlements by entity/currency.
3. Present missing/duplicate/mismatched lines as owned exception cases.
4. Review cashier cash counts and deposits separately from online settlement.
5. Close the operational period after reconciliation or explicitly accepted exceptions.
6. Export versioned totals and line-level provenance for the external accountant.

Late evidence is recorded with occurrence and posting dates; closed-period corrections follow an approved reopen or later-period adjustment policy. Proposed R1 exports have review/acknowledgement records; they do not simulate a full ledger close.

**Acceptance:** successful gateway transaction remains distinguishable from bank settlement; totals reconcile to source evidence; regenerated export identifies version and period; report access is accounting-entity scoped.

## O01 — Procurement, stock and materials — later release

Requisition → budget/authority review → purchase order → partial/full goods receipt → discrepancy review → supplier invoice matching. Procurement owns supplier/order/receipt evidence; Inventory owns accepted stock movements. Receipt acceptance and resulting stock posting require one coordinated transaction or a durable uniquely keyed handoff with visible pending status.

Books/material lists are versioned by curriculum/year/edition. Reservation → fulfilment → issue/loan/sale. Sales can create fee obligations only through Fees contracts. Returns inspect condition and decide restock, replacement or financial adjustment separately. Backorders require an explicit policy; quantities cannot silently go negative.

**Acceptance:** competing orders cannot oversell; partial delivery leaves remaining quantities open; duplicate goods receipt does not add stock twice; grade change proposes material review rather than a forced purchase.

## O02 — Library — later release

Catalogue and individual copies → available reservation → checkout → renewal/return → condition inspection. Lost/damaged items require reviewed replacement/fine rules. Fine request uses a unique source reference; Fees-disabled operation retains a recommendation without inventing a financial posting.

**Acceptance:** one copy cannot have conflicting active loans; school leaving creates a return task; fine disputes and waived fines remain traceable.

## O03 — Transport — later release

Approve vehicle/route/stop capacity and staff → assign dated student service → build trip roster → record boarding/alighting and incidents → close trip. GPS status includes observation time, stale threshold and provider availability. Dispatch owns response to missing students and route deviations under school policy.

**Acceptance:** location access is scoped and restricted; stale GPS is clearly labelled; a stopped service does not keep a child in the next trip roster; an outage has a manual roster/contact procedure. Emergency behaviour must be validated before production use.

## O04 — Boarding and meals — later release

Approve dated bed/meal allocation → check capacity and conflicts → daily rollcall/order → leave request with authorised approver → departure/expected return → actual return or overdue escalation. General enrolment and boarding participation have separate dates.

**Acceptance:** beds cannot be double allocated; leave approval does not fabricate attendance; missed return produces an owned escalation; meal cancellation/billing follows an explicit cutoff rule.

## O05 — Restricted health — pilot decision / later release

Authorised staff record verified allergy/care information and provenance → approve operational instructions → log incident → contact authorised guardian/emergency process → restricted follow-up and closure. Separate operational safety instructions from confidential clinical/support notes. Software does not make medical decisions.

**Acceptance:** appropriate staff can access approved safety instructions within scope; ordinary teachers cannot browse restricted notes; access is audited; corrections retain provenance. Pilot must decide who validates instructions and how staff operate during outages.

## O06 — Payroll and general accounting — later release

Payroll: approved employment/pay terms → period inputs → draft calculation → independent review → approved run → controlled payment handoff → reconciliation → corrections in an explicit revision/adjustment. Tax/benefit rules require jurisdiction-specific validation.

Accounting: approved source posting map → balanced entity/currency journals → reconciliation → period close → controlled adjustments. Payroll owns pay calculations; Accounting owns postings; Payments continues to own student collection truth. No universal payroll/accounting implementation is assumed by this plan.

**Acceptance:** salary view and payment approval are separate grants; journals balance; duplicate source delivery posts once; closed-period and payroll corrections preserve original evidence.
