# Application documentation map

**Authoritative scope:** [74 Fixed School ERP MVP Scope](delivery/74_Fixed_School_ERP_MVP_Scope.md). It supersedes earlier goals, guides and plans, which are obsolete as scope sources.

Start at [STATUS](../STATUS.md) for current state, database truth, credentials location and next work. [README](../README.md) is the short setup guide; [AGENTS](../AGENTS.md) holds contributor rules. This map separates useful application references from dated reviews and obsolete UI notes.

## Everyday documentation

| Need | Use |
|---|---|
| Current work, known risks and verification limits | [STATUS](../STATUS.md) |
| Install and start the application | [README](../README.md) |
| Contributor and database rules | [AGENTS](../AGENTS.md) |
| Walk through the application | [Manual runbook](guides/71_Manual_Testing_and_User_Journeys.md), [school-admin journey](guides/73_School_Admin_User_Journey_Manual.md) |
| Reuse UI components and theme | [UI conventions](../frontend/COMPONENTS.md) |
| Catalogue inventory and missing operations | [Feature inventory](brain/FEATURE_GAPS.md), [machine-readable inventory](brain/feature-gaps.json) |
| Find a domain rule or owner contract | Application-area groups below |
| Investigate an earlier decision or test run | [Archive index](archive/README.md), [evidence](brain/evidence) |

## Folder layout

| Folder | Documents | Purpose |
|---|---:|---|
| [product/](product/) | 15 | Product scope, workflows, ownership, access and acceptance |
| [technical/](technical/) | 7 | Database, API, UI and implementation contracts |
| [foundation/](foundation/) | 10 | Identity, setup, calendar, registry and shared execution |
| [family-access/](family-access/) | 15 | Guardian authority, evidence, accounts and family access |
| [academics/](academics/) | 3 | Academic setup, enrolment and attendance owners |
| [delivery/](delivery/) | 3 | MVP and phased delivery scope |
| [admissions/](admissions/) | 3 | Admissions and privacy contracts |
| [administration/](administration/) | 5 | Local authentication and platform/school administration |
| [guides/](guides/) | 2 | Practical manual journeys |
| [archive/reviews/](archive/reviews/) | 9 | Dated reviews and execution checkpoints |
| [archive/decisions/](archive/decisions/) | 1 | Superseded scope decision 52 |

All 73 numbered documents are retained. There are no numbered documents directly in the planning root. Generated contracts and historical evidence keep their existing locations.

## Useful application references

Documents 01–73 are now physically grouped by application area, retaining their numbers and filenames for traceability. The nine dated reviews and superseded decision 52 remain in archive categories. These are reference specifications, not competing status reports. Retained dated implementation notes do not prove current behavior, approval, deployment or feature completion. Every retained numbered document appears in one group below.

### Product requirements and acceptance

Target requirements for workflows, ownership, access, money, operations and acceptance. Proposed policies and future modules are not automatically approved or implemented.

- [01 Product Scope and Features](product/01_Product_Scope_and_Features.md)
- [02 People and Academic Flows](product/02_People_and_Academic_Flows.md)
- [03 Money and Operational Flows](product/03_Money_and_Operational_Flows.md)
- [04 Service and Publication Flows](product/04_Service_and_Publication_Flows.md)
- [05 Ownership Access and Integration](product/05_Ownership_Access_and_Integration.md)
- [06 Operations and Acceptance](product/06_Operations_and_Acceptance.md)
- [07 Decisions and Delivery Gates](product/07_Decisions_and_Delivery_Gates.md)
- [08 Commercial Plans and Nonpayment](product/08_Commercial_Plans_and_Nonpayment.md)
- [09 Record Relationships and Invariants](product/09_Record_Relationships_and_Invariants.md)
- [10 RBAC and Policy Catalogue](product/10_RBAC_and_Policy_Catalogue.md)
- [11 Module Connections and Lifecycle](product/11_Module_Connections_and_Lifecycle.md)
- [12 End Phase Feature Flows](product/12_End_Phase_Feature_Flows.md)
- [13 Production Operating Model](product/13_Production_Operating_Model.md)
- [14 Exception and Acceptance Matrix](product/14_Exception_and_Acceptance_Matrix.md)
- [15 End State Roadmap and Traceability](product/15_End_State_Roadmap_and_Traceability.md)

### Database, API, UI and delivery contracts

Reference specifications and task/evidence rules. The database catalogue describes the target; forward migrations define installed schema. STATUS controls current work and test execution.

- [16 Database Contract](technical/16_Database_Contract.md)
- [19 Implementation Contract](technical/19_Implementation_Contract.md)
- [20 UI Module Contract](technical/20_UI_Module_Contract.md)
- [21 Deterministic Acceptance](technical/21_Deterministic_Acceptance.md)
- [22 Decision and Activation Gates](technical/22_Decision_and_Activation_Gates.md)
- [24 Implementation Tasks and Evaluation](technical/24_Implementation_Tasks_and_Evaluation.md)
- [25 Web First and Coding Handoff](technical/25_Web_First_and_Coding_Handoff.md)

### Identity, setup, calendar and shared execution

Owner boundaries and implementation rationale. Counts and test results describe the original slices.

- [27 Identity and Tenant Foundation](foundation/27_Identity_and_Tenant_Foundation.md)
- [28 RBAC and Controlled Onboarding](foundation/28_RBAC_and_Controlled_Onboarding.md)
- [29 Setup Owner Commands](foundation/29_Setup_Owner_Commands.md)
- [30 Calendar and Activation Foundation](foundation/30_Calendar_and_Activation_Foundation.md)
- [31 Calendar Owner APIs and Web](foundation/31_Calendar_Owner_APIs_and_Web.md)
- [33 Evidence and Execution Foundation](foundation/33_Evidence_and_Execution_Foundation.md)
- [34 Activation Owners and Worker](foundation/34_Activation_Owners_and_Worker.md)
- [35 Registry and Placement Foundation](foundation/35_Registry_and_Placement_Foundation.md)
- [36 Student Owner APIs and Web](foundation/36_Student_Owner_APIs_and_Web.md)
- [37 Closed Command Receipts](foundation/37_Closed_Command_Receipts.md)

### Guardian, evidence and account lifecycle

Retain security, evidence, relationship, authority and transaction rules even where the user journey is incomplete.

- [38 Guardian Authority Foundation](family-access/38_Guardian_Authority_Foundation.md)
- [39 Guardian Staff Collection](family-access/39_Guardian_Staff_Collection.md)
- [40 Pending Guardian Links](family-access/40_Pending_Guardian_Links.md)
- [41 Restricted Evidence Adapters](family-access/41_Restricted_Evidence_Adapters.md)
- [43 Restricted Evidence Transport](family-access/43_Restricted_Evidence_Transport.md)
- [44 Guardian Link Verification](family-access/44_Guardian_Link_Verification.md)
- [45 Contact Verification](family-access/45_Contact_Verification.md)
- [46 Guardian Link Lifecycle](family-access/46_Guardian_Link_Lifecycle.md)
- [47 Account Invitations and Claims](family-access/47_Account_Invitations_and_Claims.md)
- [48 Independent Account Binding](family-access/48_Independent_Account_Binding.md)
- [49 Purpose Invalidation Foundation](family-access/49_Purpose_Invalidation_Foundation.md)
- [50 Account Revocation](family-access/50_Account_Revocation.md)
- [57 Guardian Purposes and Children Portal](family-access/57_Guardian_Purposes_and_Children_Portal.md)
- [58 Staff Family Access Management](family-access/58_Staff_Family_Access_Management.md)
- [59 Account Binding Renewal](family-access/59_Account_Binding_Renewal.md)

### Academic setup, enrolment and attendance

Domain owner rules and permission/lifecycle boundaries.

- [42 Academic Setup Owners](academics/42_Academic_Setup_Owners.md)
- [53 MVP Enrolment Owner](academics/53_MVP_Enrolment_Owner.md)
- [54 MVP Attendance Owner](academics/54_MVP_Attendance_Owner.md)

### Delivery scope and family expansion

Scope decisions and phased requirements. Read together with STATUS; old phase names and completion statements are historical.

- [51 MVP Delivery Reset](delivery/51_MVP_Delivery_Reset.md)
- [55 Phase2 Family and Expansion](delivery/55_Phase2_Family_and_Expansion.md)
- [60 Phase1 School ERP Plan](delivery/60_Phase1_School_ERP_Plan.md)

### Admissions and privacy

Private/unreleased owner contracts and jurisdiction baseline. These do not prove public collection is released or provide current legal approval.

- [61 Admissions Enquiry Owner Contract](admissions/61_Admissions_Enquiry_Owner_Contract.md)
- [63 India Admissions Data Protection Baseline](admissions/63_India_Admissions_Data_Protection_Baseline.md)
- [64 India Admissions Consent Evidence Owner](admissions/64_India_Admissions_Consent_Evidence_Owner.md)

### Local sign-in and platform/school administration

Authentication and handoff references. Consult STATUS for environment truth, assurance limitations and remaining verification.

- [66 Local Credentials and Multi Login Architecture](administration/66_Local_Credentials_and_Multi_Login_Architecture.md)
- [68 Local Password Sign In](administration/68_Local_Password_Sign_In.md)
- [69 Platform to School Administrator Handoff](administration/69_Platform_to_School_Administrator_Handoff.md)
- [70 Platform Admin Multi School Plan](administration/70_Platform_Admin_Multi_School_Plan.md)
- [72 Local Platform Administrator](administration/72_Local_Platform_Administrator.md)

### Manual application journeys

Practical walkthroughs. Verify controls against the current UI and permissions; keep credentials only in environment files.

- [71 Manual Testing and User Journeys](guides/71_Manual_Testing_and_User_Journeys.md)
- [73 School Admin User Journey Manual](guides/73_School_Admin_User_Journey_Manual.md)

## Generated contracts and supporting records

| Location | Treatment |
|---|---|
| [contracts/](contracts) | Executable planning definitions, builders, validators and generated JSON. Preserve paths and use existing tools; do not hand-edit generated outputs. |
| [Feature inventory](brain/FEATURE_GAPS.md), [JSON inventory](brain/feature-gaps.json) | Generated by the existing npm run plan:audit script. Dated overlays are historical; STATUS records current verification limits. |
| [Decisions](brain/decisions.json) | Structured decisions and task references. |
| [Contract snapshot](brain/contract-snapshot.json) | Reviewed hashes. Refresh only after reviewing and recording the exact delta. |
| [Evidence](brain/evidence) and other brain/phase1-* or dated UI folders | Historical outputs, fixtures and screenshots. Keep paths because tests, generators and history reference them. Evidence applies only to its recorded revision/run. |
| [Original blueprint](reference/School_ERP_Ground_Up_Blueprint.md) | Architectural background outside the daily work queue. Old scope and schema counts are not current truth. |
| [Archive](archive/README.md) | Superseded decisions, dated reviews and implementation diaries. Consult only for provenance. |

Dated UI folders include [audit context](brain/ui-audit-2026-10-28/README.md) and [owner-journey context](brain/ui-owner-journey-2026-10-28/README.md). The [30 October report](brain/evidence/end-to-end-review/REPORT.md) is also dated evidence, not current release acceptance.

## Maintenance rules

- Update STATUS for progress and next work; update the relevant existing specification when a domain rule changes. Avoid new summaries, handoffs or duplicate checklists.
- Keep README focused on setup, this map on navigation, COMPONENTS on UI, and the two manual guides on practical journeys.
- Remove obsolete guidance only after checking incoming links and unique requirements. Preserve dated evidence and repair incoming/outgoing links.
- Keep generated files and evidence at stable paths. Use existing package scripts and planning tools; run tests only when requested.
- Resolve conflicting scope/policy decisions explicitly. Old test results, target counts and installed tables never establish a completed feature.
