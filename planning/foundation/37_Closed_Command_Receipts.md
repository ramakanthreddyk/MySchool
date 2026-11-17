# Closed command receipts and compatible replay

This slice closes the older setup/activation/job saved-result format gap. It adds no tables, migrations, API routes or screens: the installed closure stays 49 tables/eleven migrations, with 37 implemented operations and seven partial staff modules. Published migrations 0001–0011 remain unchanged. Guardian, placement, enrolment and later owners remain separate implementation work.

The canonical [receipt builder](../contracts/receipt-contracts.cjs) derives six metadata profiles from their existing read DTOs and registers narrow student and job-retry profiles. The generated [payload registry](../contracts/payload-registry.json) and [OpenAPI](../contracts/openapi.json) require a versioned snapshot envelope, exactly the owner-specific keys, registered types, explicit nullable values and no duplicate keys. New owners must register their outcome before they can use the shared codec.

| Owner | Stored outcome and replay |
| --- | --- |
| schools, campuses, accounting_entities, academic_years, terms, campus_accounting_assignments | Exact existing metadata DTO, including original version, nullable values, date-only strings and timestamps |
| students | Original id/version only; no names, birth date, gender, aliases or contact information |
| job_runs retry | Original queued id/status, even when the actual job has subsequently completed; ETag retains the existing current-job behavior |

Setup and activation share the metadata profiles. The [single codec](../../backend/commands/receipts.mjs) rejects wrong owner/resource/tenant, mismatched immutable parent context, duplicate/unknown/missing keys, invalid types/dates/statuses, future versions and unregistered owners. It never returns stored JSON directly. Existing current session, same-binding action/view/field, scope, capability and applicable policy checks run before decoding. Job replays also require current initiating-member/source authority. New receipts remain part of the owner/history/audit/outbox transaction.

```mermaid
flowchart LR
  Request[Authenticated command with key and version] --> Authority[Lock and reauthorize current source owner]
  Authority --> Replay{Matching completed command?}
  Replay -->|Yes| Decode[Closed typed or explicitly supported legacy decoder]
  Decode --> Outcome[Original authorized response]
  Replay -->|No| Write[Owner effect and audit/event in one transaction]
  Write --> Encode[Registered typed receipt]
  Encode --> Outcome
```

Compatibility is explicit and does not rewrite historical data. Valid bare receipts from the six older metadata owners and job retries are decoded against the same closed field/type/context rules. Their original JSON response values remain unchanged; no audit, event or new command is emitted. Students have never shipped a bare personal-response receipt and reject that format. Malformed envelopes cannot fall back to the legacy decoder. Unknown extra fields fail closed rather than being silently omitted. Scheduled activation still replays the original draft record and original job ID after execution.

`command_requests.safe_result` and `request_payload` are system-only storage in the schema/field policy and absent from generic read/author DTOs. Generic command viewing/exporting cannot reveal owner snapshots, private reasons, policy pins or actor context. Authorized source-owner replay is the only released outcome consumer. Institution metadata fields retain their existing field classification and clearance; closed encoding does not declassify them. No student personal snapshot enters retry storage or audit/events.

Verification uses independent AJV JSON Schema validation of all eight released profiles, actual signed-OIDC/HTTP/PostgreSQL fixtures for six legacy metadata replays, corruption/tenant/version/parent checks, atomicity and delayed activation/job replay. The final checkpoint and actual suite counts are recorded in [HANDOFF](../archive/HANDOFF.md). AJV 8.20.0 is pinned as a test-only dependency using the version already installed by the parser dependency tree. No external provider or PostgreSQL production acceptance is implied.

Next: guardian contact/link verification and purpose grants; programme/grade/section APIs and responsive forms; enrolment approval/history/overlap/capacity and real retained-usage adapters before attendance. BASE.retry remains partial until later owners, crash/concurrency/external uncertainty and independent acceptance are complete. Provider choice remains deferred.
