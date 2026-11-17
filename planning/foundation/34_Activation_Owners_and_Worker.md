# School and academic-year activation

14 October 2026. Implemented owner/API/web slice; live release still requires applicable independently approved records and deployment acceptance.

Migration 0009 installs the existing target policy_bindings table and adds nullable command_requests.request_payload. There are now 38 installed tables/nine migrations. Target totals are 288 tables, 3306 columns and 959 foreign keys. The extra column closes the missing durable request context for delayed owner execution; no new ledger/table duplicates the command or job identity. Earlier migrations remain unchanged and prior command rows keep a NULL snapshot.

## Public operations and web consumption

- `schools_activate` and `academic_years_activate`: canonical POST command paths, generated input/response models, opaque session cookie, exact Origin/custom header, Idempotency-Key and If-Match. Body accepts reason and optional effective_on/evidence_object_id; client-supplied actors, snapshots and status changes are rejected.
- Immediate activation returns the active owner record with its new ETag. Future activation returns the original draft record and an exposed X-Job-ID header. The generated contract documents that the operation is accepted for scheduling; completion comes from job_status and a fresh owner read.
- `job_status` and `job_retry`: the initiating current member needs the shared job permission and current same-binding source activation/view authority. The source command is validated, its actor/policy/evidence rechecked and only id/status/result_id/error_code projected. No request reason, policy text, storage identity, source checkpoint or credential appears in the response. Retry uses If-Match and a durable unchanged-key receipt; altered retries conflict. Requeue, verifiable audit, registered F23.job_runs.retry.v1 event and receipt share a transaction. Completed, unknown/external, exhausted or expired jobs cannot be reset as replacement work.
- School/year list and detail screens expose eligible activation actions. Forms retain reason/date through failures and version conflicts; reloading the current version keeps the draft. Access refresh occurs before sending. Scheduled work is presented as pending and has status/retry controls. Logout, tenant switch, stale requests and navigation clear/ignore old context. The existing navy/lavender/off-white preference remains in force.

## Primary approval profiles

Actual effective policy_versions records must have a pinned approved/applied policy workflow and an independently named active reviewer currently allowed to approve policy. Review dates/effective dates and policy_bindings must be current. A binding must cover the actual school/organisation and, when member-specific, the actual initiating member. Multiple different current policies for a required key are rejected as ambiguous. Metadata-only approval cannot authorize activation.

The selected_option text contains one of these strict, versioned JSON profiles; unknown keys or expression text are rejected. Values below illustrate isolated fixture shape, not approvals or production defaults:

```json
{"schema_version":1,"profile":"school_activation_v1","academic_year_id":"<actual approved year UUID>","minimum_campuses":1}
{"schema_version":1,"profile":"calendar_activation_v1","minimum_terms":1,"require_nonoverlap":true}
{"schema_version":1,"profile":"accounting_assignment_activation_v1","charge_categories":["<actual approved category>"]}
```

Keys/decisions are activation.school/D01, activation.calendar/D09 and activation.accounting/D06. School activation requires all three; year activation requires its calendar policy and an active parent school. Category lists, calendar references and completeness rules come from those approved records. Startup never creates an approver, binding, capability, purchase, worker principal or policy.

School readiness locks the draft school, approved draft year, contained draft terms, active campuses and their date-covered assignments to active entities. It rejects insufficient terms/campuses, disallowed term overlap, missing categories/assignments, closed entities and retained non-draft calendars. Year activation checks the active parent school and approved draft calendar/terms. It activates the year; there is no invented separate terms_activate command. Active-calendar edits still require reviewed downstream impact handling.

Optional request evidence must match a relevant approved policy's object reference. Every policy evidence reference is checked even when omitted from the request. Evidence must be clean, finalized, internal and backed by the latest clean scan; personal/financial/salary/clinical and unrelated/foreign objects cannot be used as generic governance evidence. Source authorization uses the actual scoped approved owner policy and source action, with no raw object read/download route. Versioned storage/scanner/upload/download services remain separate pending work.

## Delayed execution and authority

The immutable typed request snapshot stores target/expected version, initiating membership, original reason/date choice, actual parent school/version/timezone, optional evidence and exact policy IDs/versions/binding IDs/content hashes. The worker reconstructs the original request and verifies its digest. Changing a policy payload without changing its numeric version still invalidates the job. Changing the parent timezone/version invalidates a scheduled academic-year activation and prevents a new retry from requeuing that stale context. Unchanged approved context can retry and complete. Generic PATCH and runtime SQL column grants cannot update owner status.

Dates use the actual school calendar timezone, with strict valid date validation, no past requested activation and a bounded scheduling horizon of 365 days. Future execution is scheduled at local midnight with a one-day execution deadline. At the due date it rechecks current initiating membership, source roles/fields/capabilities, reviewed policies, evidence, record version and prerequisites. The worker principal's current real scopes must cover that source school. New fences prevent stale execution/heartbeat; local owner state, HMAC audit, minimal event and job completion are atomic. Failed checks preserve the draft owner record. Exact-key request replay reauthorizes current source authority before returning its original accepted receipt.

Future downstream enrolment/attendance/charge/result tables remain an explicit retained-usage gate. Their actual owner impact checks must be registered before further activation is released once those owners are installed; table presence is not interpreted as history approval. This gate is recorded in access-runtime.json and must be resolved alongside registry/enrolment, rather than silently removed.

## Operation

Web/backend setup continues to apply shipped migrations automatically. For scheduled activation, provision a separate existing non-owner/non-bypass worker database role, register its reviewed tenant-bound active service principal and actual scope/permission/capability manifest, and configure WORKER_DATABASE_URL for the same server/database as the backend. Its credential_secret_ref is postgres-role:<actual role>; this is a database-role binding, not a stored password. Invalid/foreign scopes, malformed manifests and ambiguous matching principals cannot be scheduled.

```powershell
npm run db:grant-worker
npm run worker
# Operational one-pass check:
npm run worker -- --once
```

The grant command needs migration authority; it grants only an already provisioned safe role and does not fabricate source approvals or a principal. The worker needs the same AUDIT_HMAC_KEY/AUDIT_KEY_ID as the owner audit writer; it does not require an OIDC client secret. It processes only the registered local activation owners, shuts down between operations and retains durable state on failure. Raw database credentials belong to trusted backend/worker processes, never browser or school users.

## Evidence and remaining scope

Tests cover immediate/year-parent order, changed/same retries, stale versions, invalid types/year zero, wrong tenant, independent approval/capability/assignment failures, policy-pinned due jobs and stale worker replay, clean policy-bound evidence, rollback after failed event writing, guarded job projection/retry and desktop/phone conflict/refresh/logout. Due-date tests use an isolated worker SQL clock fixture; production provides no clock override. Real PostgreSQL multi-connection contention/TLS/restore and actual worker/provider/domain approval acceptance remain open.

Checkpoint recording now validates all target task IDs before tests, captures source/contract/validator hashes before and after, checks task specification stability and requires unit/browser/OpenAPI/contract/DAG/negative checks before publishing evidence. A file or specification change during verification rejects the checkpoint while retaining artifacts. Final activation-parent-verified passes 50 automated groups, four browser scenarios (desktop/phone each), independent OpenAPI, contract/DAG and 15 planning cases. Source remains unchanged after regeneration. Counts/artifacts and nine partial evidence records are in HANDOFF. Earlier incomplete/source-drift attempts remain retained and do not establish the final verified build.

This closes four more operation implementations, taking the runtime inventory to 33/1147 operations. Registry/enrolment, attendance and the other target modules remain tracked work; six setup screens remain partial against their full target specifications. The all-module application and live release are not complete.
