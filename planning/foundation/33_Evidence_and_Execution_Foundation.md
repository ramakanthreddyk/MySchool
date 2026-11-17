# Evidence and durable owner execution foundation

14 October 2026. Migration 0008 installs four existing target tables: objects, object_scan_results, object_access_links and job_runs. The installed closure is now 37 tables/eight migrations. Target totals remain 288 tables/3305 columns/959 foreign keys. Startup and database setup discover/apply the migration automatically with the configured migration connection; earlier migrations are unchanged.

## Evidence boundary

Objects require a SHA-256 checksum and nonempty storage identity. After upload finalization, tenant/storage key/version/content type/size/checksum/classification/retention/key identity is frozen. State transitions are explicit; rejected/deleted evidence cannot become clean again. Replacement bytes require a new object.

Scanning locks the exact object. Upload-pending, deleted/rejected, unversioned, foreign and future-dated scan inputs are rejected. Results are append only and strictly newer than prior retained results, including tie rejection. Deferred object and scan triggers validate the final persisted tenant state, restoring the caller's context after checking. Clean/retained objects require finalized storage identity and the latest clean scan. Recording a malicious or failed scan against a clean object requires an atomic rejection/quarantine update; leaving it clean rolls back.

Access-link hashes are 32 bytes with finite bounded expiration and nonempty purpose. All four tables have forced tenant RLS. The web runtime receives no object, scan, access-link or job grants and cannot execute worker authority functions. Storage download/upload and source-owner evidence authorization are not implemented by SQL row presence or public classification. No scanner/provider is invented; scanning tests explicitly use isolated fixtures.

## Worker boundary

The local worker engine is `backend/jobs/engine.mjs`. Its registered owners must declare a kind, exact permission/capability, `local_transaction` mode and separate current-authority/owner-effect callbacks. Missing, duplicate and external-outcome adapters are not executable. There is no public arbitrary-job submission endpoint.

`enqueueJob` runs within an already authorized owner transaction. It requires explicit tenant, current tenant-bound worker principal, owner-controlled source key and strict UTC timestamps. Its empty initial checkpoint never holds browser session credentials. Tenant/kind/source uniqueness deduplicates scheduling; altered principal/actor/workflow/time/expiry with the same identity conflicts. Actor/workflow composite foreign keys preserve tenant identity. Owner job identity and scheduled/expiry timestamps are immutable after creation.

Use a separate non-owner/non-bypass database worker role, explicitly provisioned with `grantWorker`. It is never provisioned or granted by web startup. A controlled administrator must register the matching tenant-specific active `worker` service principal, `credential_secret_ref` equal to `postgres-role:<actual worker role>`, and bounded current scope/permission/capability manifest. No worker principal, scope grant or owner capability is automatically seeded. The authority function locks the principal and initiating user/membership without granting worker identity/permission writes or session reads.

Claims select only due, nonexpired, registered work within that principal's tenant and manifest. `SKIP LOCKED` and row locks protect claims; each acquisition receives a new UUID fence and increments its attempt/version. Leases are bounded to 30–300 seconds, with heartbeats extending only a live authorized claim. Exhausted/expired eligible work is failed with a safe code instead of silently waiting forever. Unknown kinds and `waiting_external` outcomes are not automatically retried.

Execution locks the exact current claim, rechecks current principal/initiating membership and owner authority, then performs local owner effects and completion in one SERIALIZABLE transaction. A new claim token fences an old worker, including heartbeat. Failed owner effects roll back before a separate safe failure record; provider exception text is never persisted. Completion clears lease/token/heartbeat fields. Permissions/capabilities and actual resource scope remain the owner's current authorization responsibility; a worker manifest alone does not approve a school action.

The local engine does not send money, invoke external providers or pretend an uncertain result is failed/replaced. Such handlers require their separate durable lookup/reconciliation adapter. A real PostgreSQL multi-connection claim/serialization/restore test remains required; PGlite tests prove the SQL/transaction paths, not production contention.

## Integration still required

1. Register school/year activation owners against approved domain policy formats and locked current source records; map principal scopes to each actual school/entity. Keep activation actions unavailable until their whole owner guard is implemented.
2. Add real source-owner object authorization and configured versioned storage/scan adapters, then upload/complete/download APIs and web flow. SQL evidence rows alone do not confer view/download authority.
3. Add a released worker polling lifecycle once at least one production owner is registered, plus guarded job status/retry APIs and UI. No empty registry is presented as a working school feature.
4. Finish the activation commands, registry/enrolment and attendance before later staged modules. Regenerate `plan:audit`; broad tasks remain partial until all acceptance and independent review are complete.

Tests cover due/future/expired/unknown work, unchanged/changed scheduling identity, one-time effects, heartbeats, lost leases/new fences, initiating membership/principal revocation, wrong credential, tenant isolation, SQL shape/type constraints, failure rollback and safe projection. Evidence tests cover clean-state refusal, byte/version immutability, malicious result rollback/atomic rejection, append-only ordering, foreign/pending objects and context changes at commit. Migration testing upgrades an actual seven-migration fixture, preserves its existing organisation, replays migration 0008 and checks 37 installed tables.

Final immutable checkpoint `brain/evidence/execution-core-reviewed-*` passes 40 automated groups, three browser scenarios on desktop/phone and independent OpenAPI parsing. Schema/contracts/DAG and 15 positive/negative planning cases also pass. Partial task evidence and the source digest are retained; earlier failed execution-core artifacts were not promoted to passing evidence. This is a foundation implementation checkpoint, not completed school activation, object service, all-module delivery or production acceptance.
