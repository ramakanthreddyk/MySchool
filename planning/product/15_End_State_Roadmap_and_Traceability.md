# 15 — End-state roadmap, traceability and review conclusions

## Review conclusion

**13 October 2026 update:** the user requested completion for all target modules. Documents 19–22 and the generated contracts now supply the technical implementation baseline. The prior scope-reduction review remains useful for staging; it is not the selected end-state scope. Named business/provider approvals and actual production evidence remain required under document 22.

The expanded plan now describes the target platform through enterprise operation, module run-off, reorganisation and final tenant closure. It includes relations, RBAC, plan packaging, nonpayment, connections, later-domain flows, operating requirements and a 100-case exception inventory.

It is a production-oriented planning baseline, not a claim of approved business/legal policies or verified production software. Planning completion requires closing the applicable decision register and specifying measurable contracts. Actual production readiness requires later execution evidence. No implementation is authorised by these documents.

## End-state coverage map

| Feature | Behaviour / final flows | Relations / permission / connection references | Primary exception coverage | Delivery stage |
|---|---|---|---|---|
| F01 Governance | P01; document 13 school/tenant closure | 09 foundation; 10 governance; 11 foundation | X010, X088, X097–099 | R1A; group/closure R4 |
| F02 Access | P01–02; E11 | 09 bindings; 10 entire catalogue; 11 identity | X001–016, X066, X087 | R1A; SSO R4 |
| F03 Registry | P02–03, P07–08 | 09 Students; 10 registry; 11 registry | X005–009, X017–028 | R1A; transfers R4 |
| F04 Academic structure | P01, P03–04; E01 | 09 calendar/assignments; 10 academic; 11 structure | X017–024, X029, X035 | R1A; timetable R3 |
| F05 Workforce | P04; E03 | 09 employment; 10 workforce; 11 Workforce | X012, X027–028 | R1A; extended HR R3 |
| F06 Attendance | P05; E13 offline decision | 09 attendance; 10 attendance; 11 Attendance | X020, X030–031, X035, X095 | R1A; optional offline later |
| F07 Fees | M01–02; document 08 arrears | 09 Fees; 10 finance; 11 Fees | X036–043, X049–055 | R1B |
| F08 Payments | M03–05; document 13 provider/recovery | 09 Payments; 10 finance/principals; 11 Payments | X015, X042–054, X056, X058 | R1B |
| F09 Assessment/progress | P06–07; E02 | 09 Assessment/support; 10 academic; 11 Assessment/support | X024–025, X032–034, X055 | R1C; full support R3 |
| F10 Documents | S07 | 09 Documents; 10 documents; 11 Documents | X014, X033–034, X094 | R1B–C |
| F11 Communication | S02; document 08 protected notices | 09 Communication; 10 service; 11 Communication | X005, X038–039, X071–072 | R1C |
| F12 Admissions | S01 | 09 Admissions; 10 admissions; 11 Admissions | X017–018, X068–069 | R2 |
| F13 Parent service | S03 | 09 Parent service; 10 assigned cases; 11 Parent service | X026–027, X036, X070 | R2 |
| F14 Learning | S04 | 09 Learning; 10 assignment; 11 Learning | X012, X061, X075 | R3 |
| F15 Media/website | S05–06 | 09 Media/Website; 10 publication; 11 Media/Website | X060, X073–074, X099 | R2 |
| F16 Procurement/stock | O01; E06 | 09 Procurement/Inventory; 10 stock/purchase; 11 owners | X076–079 | R3 |
| F17 Library | O02; E07 | 09 Library; 10 loans; 11 Library | X026, X059, X076 | R3 |
| F18 Transport | O03; E08 | 09 Transport; 10 route/trip; 11 Transport | X008, X041, X080 | R3 |
| F19 Boarding/meals | O04; E09 | 09 Boarding/Meals; 10 operations; 11 separate modules | X041, X081, X097 | R3 |
| F20 Health | O05; E10 | 09 Health; 10 restricted/emergency; 11 Health | X013, X041, X081–082 | Pilot decision or R3 |
| F21 Payroll/accounting | O06; E04–05 | 09 separate owners; 10 finance/HR; 11 separate dependencies | X053, X078, X083–084 | R4 |
| F22 Reporting | S08; E12 | 09 projections; 10 reporting; 11 Reporting | X014, X067, X084, X088, X094 | Basic R1; group R4 |
| F23 Migration/integration | 06 migration; E11–12 | 09 mappings; 10 service principals; 11 Integration | X019, X023, X050, X085–092 | Imports R1; connectors R4 |
| F24 Commercial | Document 08 entire lifecycle | 09 commercial; 10 entitlements; 11 Billing | X056–067, X097–099 | R1; expansion all stages |

P, M, O and S flows are in documents 02–04; E flows are in document 12. Numbers 09–11 above are planning documents. Scenario references resolve to document 14. Basic pilot scope remains narrower than the final catalogue; no target module is implied to be delivered immediately.

## Canonical specification register

| Artifact | Present planning baseline | Completion required before affected development |
|---|---|---|
| Data dictionary | 16 original catalogue; 19 implementation-schema and field-policy overlay | Enforced migrations/owner invariants; approved real-data retention/collection policy |
| Module catalogue | 01/11 purpose/dependencies; modules-ui and operations catalogues | Runtime hard/optional/run-off dependency validation and staged activation |
| Permission catalogue | 10 principles; field-policy and operations exact keys; 19 decision rules | Implemented endpoint/field/job policies with denial evidence |
| API contracts | openapi.json; 19 serialization/error/idempotency/concurrency contract | Runtime adapters, standards tooling and pinned chosen-provider wire contracts |
| Event catalogue | events.json; bounded payload-registry; 19 sequence/privacy/recovery | Implemented owner/consumer atomicity and compatibility/replay evidence |
| Scenario matrix | 14 inventory; 21 synthetic fixtures and deterministic module/race cases | Named execution owners and observed implementation evidence |
| Commercial policies | 08 proposed packages/meters/nonpayment | Approved prices, terms, notice/grace/run-off dates and scope definitions |
| Operations | 06 targets; 13 operating model | Chosen stack/providers, tested recovery/load, coverage, runbooks and training |

These are specification artifacts and implementation/activation obligations, not claims of running software. Each module gets its own controlled implementation set; shared policy changes review all dependent modules.

## Complete stage gates

| Stage | Business capability | Mandatory exit / handover |
|---|---|---|
| P0–P2 planning | Approved pilot and target boundaries | Decisions/owners, R1 contracts, target flow/dependency consistency and measurable acceptance |
| R1A foundation | Verified records, staff access and attendance | Two-tenant/security evidence, migration reconciliation, outage process, staff training |
| R1B finance | Controlled liabilities, collection and run-off | Accountant-validated examples, provider failure/reconciliation, cashier controls and nonpayment policies |
| R1C family pilot | Safe published information and notices | Verified households, restricted-data denial, documents/revisions, usability and current-recipient checks |
| R2 service/presence | Acquisition, parent service and public publishing | Offer handoff, case escalation, consent removal, domain/provider exit and support training |
| R3A academics/workforce | Curriculum, electives, timetable, learning and support | Scheduling conflicts, assignment expiry, confidentiality and staff handover evidence |
| R3B stock/library | Purchasing, exact stock, lending and optional sales | Inventory concurrency, partial delivery/returns, finance handoff and supplier controls |
| R3C safety services | Transport, boarding, meals and Health where selected | Approved safeguarding/health procedure, current-trip/resident continuity, restricted access and outage rehearsal |
| R4A enterprise | Groups, SSO and selected connectors | Group boundaries, verified SSO recovery, sync authority/reconciliation and transfer controls |
| R4B financial expansion | Payroll and Accounting where selected | Market-specific policy validation, independent approvals, disbursement unknowns, period reconciliation/close |
| R5 steady operation | Reliable scale, releases and support | Periodic access/retention/vendor reviews, monitored targets, capacity/recovery evidence and training |
| R6 restructure/exit | Reorganisation, module retirement or tenant closure | Reviewed migration/run-off, acknowledged exports, domain/vendor handover, holds and final closure evidence |

R3/R4 increments can be reordered only after dependency and policy review. Each has its own readiness gate; no global launch requires purchasing every optional module. R5/R6 are lifecycle commitments designed now, not optional afterthoughts.

## Additional final-phase decisions

| ID | Required choice | Owner | Must precede |
|---|---|---|---|
| D21 | Parent arrears protected capabilities and optional-service conditions | Principal/finance/safeguarding reviewer | Any automated arrears restriction |
| D22 | Platform packages, scopes, metering, notice/grace/run-off/archive duration | Commercial/product owner | Sale or subscription enforcement |
| D23 | Payer responsibility, household visibility and cross-child allocation | Finance/data owner | Family payment flows |
| D24 | Timetable/elective/travel/capacity and substitution policies | Academic/HR lead | Advanced academics |
| D25 | Supplier controls, stock units/valuation/expiry and return rules | Procurement/finance lead | Purchasing/sales modules |
| D26 | Transport pickup, boarding leave, dietary and emergency-access procedures | Safeguarding/operations/health leads | Safety-service activation |
| D27 | Payroll/tax/leave and disbursement ownership | HR/qualified finance reviewer | Payroll |
| D28 | Journal mappings, periods, FX/inter-entity settlement and consolidation scope | Qualified accounting owner | Accounting/group finance |
| D29 | SSO provisioning/deprovisioning, recovery and connector SLAs | Security/integration owner | Enterprise activation |
| D30 | Optional offline data scope/device trust and multi-region triggers | Product/security/operations | Offline writes or regional expansion |
| D31 | Export/archive retention, vendor handover and closed-tenant recovery | Data/commercial/operations owners | Contract terms and closure |
| D32 | Support/emergency authority, exception review and release approval coverage | Governance/security/operations | Production pilot |

D01–D20 remain in document 07. No decision is approved merely by appearing in this plan. Unknown prices, jurisdictions, providers and named owners remain explicit and block the relevant policy/activation rather than forcing fictitious completeness.

## Coverage maintenance rule

Every proposed feature links to records, actions/scopes, one main flow, dependencies, entitlement, debt effect if any, failure recovery, privacy/retention, migration and acceptance cases. A missing link blocks planning sign-off for that feature. Review changes to these links across the entire end-state catalogue, even when delivery is incremental.

The review addressed the previous gaps in final-phase detail, scope/permission mixing, payer versus guardian authority, commercial versus student arrears, per-module run-off, provider unknown outcomes, source authority, recovery of stale restrictions and closure. Revisit this plan when market/pilot decisions change; approval and verification are still required for those concrete choices.
