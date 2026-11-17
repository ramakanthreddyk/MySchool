# Restricted pending-link evidence transport

## Runtime profile-read overlay — 28 October 2026

Current evidence authority resolution also reads the organisation's assigned
module profile. `grantEvidence` grants the restricted evidence role SELECT on
only `tenant_id` and `profile_key` of `tenant_access_profiles`; forced tenant
RLS applies. It grants no profile mutation or receipt-hash access. A focused
isolated fixture checks those limits and cross-tenant denial. The family journey
still fails on the separate portal-permission to feature-profile mapping; this
grant does not approve or enable any business policy or role. Existing deployed
roles have not received this grant. See the latest HANDOFF.

20 October 2026. Implements the three existing shared reservation/completion/download operations, adds the two necessary typed content PUT/GET transports, and integrates restricted reviewer controls into pending guardian-link details. New `object_uploads` records a real immutable guardian-link/object/uploader/command association; the original object schema did not contain a durable source relationship. Forward migration 0016 adds this existing-owner child contract without changing migrations 0001–0015.

The refined target is 289 tables, 3319 columns, 964 relations and 1149 operations across the same 24 feature groups. The declared installed closure is 52 tables/sixteen migrations; executable inventory is 63 operations and twelve partial staff modules. No migration execution or runtime/browser acceptance is claimed in this slice. Full testing remains deferred by user instruction.

## Concrete source boundary

Only an actual pending, proof-free guardian link is accepted. `object_uploads.guardian_link_id` is a tenant FK; no arbitrary owner name, free-form source UUID or submitted school supplies authority. The server pins actual link/student/guardian versions and school, approved policy version/content/binding and current evidence principal. Uploader membership and the completed upload command are retained separately, with exact command actor attribution checked at commit. The only mutable child value is its one-time finalized object version.

Preparation requires current guardian-link verify/view/personal and parent view/personal on one safeguarding reviewer binding, current source-school capability and actual MFA/strong authentication as selected by approved policy. Shared guardian/parent hard denials remain effective. School actors still need an existing verified same-school guardian relation; organisation authority handles unlinked guardians. The code reuses the actual registry source/denial helpers. Evidence preparation invokes no verification workflow decision, changes no guardian-link state and creates no account, purpose, consent or family access.

Current independently approved scoped `registry.guardian_evidence`, decision D11, must contain a closed selected-option profile with these fields:

| Field | Required value or bound |
|---|---|
| schema_version / profile | 1 / guardian_evidence_v1 |
| content_types | Nonempty distinct PDF, PNG and/or JPEG MIME subset |
| max_bytes | Positive integer up to 50 MiB, also bounded by deployment configuration |
| max_objects_per_link | Retained count, 1–20 |
| max_scans_per_object | Retained attempted scans, 1–20; interrupted attempts count |
| upload_seconds | 60–900 |
| download_seconds | 15–60 |
| required_auth | mfa or strong, from the actual session |
| retention_category | Approved bounded category identifier |
| scanner_engine | Exact approved ClamAV semantic version, no default |
| minimum_signature_version | Approved positive ClamAV signature database version floor |

Policy provenance, independent current approval, source scope, effective/review dates and optional clean internal policy evidence are checked through the existing primary policy reader. These definitions do not approve values or seed policy records. Changing the bound source/policy makes old evidence unavailable until its reviewed owner supplies a new valid association; this slice never silently rebinds proof.

## Credentials and deployment

`EVIDENCE_DATABASE_URL` must identify a separate same-database role, distinct from web, activation worker and migration credentials. It must be non-owner, non-bypass, NOINHERIT and have no role/database/replication administration rights. `npm run db:grant-evidence` provisions only an already existing role through explicit migration authority; backend startup does not grant evidence access. Existing web and activation-worker grants gain no object/source/scan access.

Every transaction requires exactly one active current tenant worker principal whose credential reference matches that evidence database role. Its closed manifest must include the exact object permission, `students.guardian_links.verify` capability and actual source school/organisation scope. The current human source authority is checked independently. The evidence role reads only the necessary source/authority tables and selected guardian-link columns, and has selected object/source/command/audit/event writes. It cannot change source status, proof attribution, account bindings, purposes, sessions, roles, approvals or policies.

Explicit storage/scanner settings in `.env.example` keep the service disabled by default. Encryption, URL-HMAC, authentication encryption and audit keys must be separate. Storage uses a private absolute directory and deployment-managed OS ACLs. Retain old encryption keys for objects and in-flight uploads. Keep all credentials, keys, scanner configuration and real school records outside source/evidence artifacts. No cloud provider or account is selected or created.

## Upload, scan and download lifecycle

Reservation uses the exact source If-Match and a stable Idempotency-Key. It checks retained per-source and tenant bounds, creates a restricted upload-pending object and immutable source child, stores only a hash of the upload token and commits a registered minimal child receipt/audit/event together. Upload URLs derive deterministically from the reservation and a private HMAC key. Exact reservation retries reauthorize and return the same URL/expiry; expiry never remints a token.

Raw PUT requires the original reservation key, original object If-Match 1, current session, configured Origin/custom header and exact current token/source/uploader. The server authorizes before reading a bounded body, verifies byte count/SHA-256/MIME signature and writes authenticated encrypted bytes outside database locks. Each reservation fixes its storage key, version and encryption key reference. Exclusive-write retries reuse only an existing file that decrypts and exactly matches the original bytes; they never overwrite it or create a new file on every lost-response retry. Finalization reauthorizes, commits quarantine and its immutable finalized version, consumes the upload link and emits one registered history/event. Exact byte retries confirm the stable finalized ETag without repeating effects.

Completion is a synchronous bounded read-only scanner operation, with a specific `ObjectCompleteInput`/`ObjectCompletion` contract rather than returning a fictitious JobStatus. Its first transaction persists quarantine, a typed private reason/intent and command/object version fence. Scanner work runs outside locks. The daemon's documented VERSION protocol is checked before and after INSTREAM: exact approved engine, minimum database version and unchanged provenance are required. Unknown replies, unavailable/version-disabled daemon, changed engine/database, integrity failure or scanner error cannot produce clean evidence. Provider signatures/text/paths are never persisted; only bounded validated provenance and safe outcome codes are retained. See the [official ClamAV protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html).

The final transaction checks current human/principal/source/policy and both fences, then atomically appends a database-timed scan, updates object state, writes audit/event and completes its closed receipt. A superseded attempt cannot commit. Process failure or authority loss leaves quarantine. Same-key retries can resume an unfinished claim or recover its exact committed result; changed input conflicts. A completed old clean receipt is refused when current state has changed. Failed scans remain quarantined, malicious scans reject. A new explicit bounded attempt is required after a confirmed failed scan. This is not an arbitrary external-side-effect worker mode.

Download issuance and redemption require a current clean/retained object, latest clean scan with approved engine/database provenance and current source authority. URLs are short-lived, hash-only, membership/purpose/object bound and have a bounded active-link count. Returning private bytes repeats authorization and integrity checks after external storage reads. Access is HMAC-audited without emitting a domain event. Responses are no-store/nosniff attachments with fixed safe filenames; no raw storage key, proof content, scanner text or supplied filename is returned. Retained rescans and other owner types remain gated.

## Web and remaining work

The generated typed client includes all five operations. The shared reviewer component hashes locally selected bounded files, preserves reservation/scan retry identities, uses the returned object ETag, checks evidence, and downloads only through same-origin validated authorized URLs. It keeps tokens, files and object IDs in memory, aborts requests and clears state on view/context/access/session loss, and adds no diagnostics to normal school pages. It explicitly states that uploaded evidence does not verify a link.

Actual contact/link verification, independent proof approval, attributed account binding, purpose grant/revoke and portal children remain unreleased. No proof/source ID is added to ordinary staff DTOs. Additional owner types require concrete reviewed foreign keys and authorizers. Retention/deletion/reconciliation, actual storage durability/ACL/key recovery, real scanner provenance/freshness operations and external PostgreSQL contention/TLS/restore remain acceptance work. Final testing must exercise source/actor/principal/policy revocation, related-school denials, exact/changed/lost-response retries, partial/crashed/concurrent scans, stale fences, token expiry/cross-member redemption, checksum/type/size/key/byte corruption, access audits, 15-to-16 upgrades and desktop/phone state clearing.

Static review (20 October 2026): 122 JavaScript sources parse; canonical structural contract and dependency checks pass. Exact contract delta and preserved migration hashes are retained in [contract review](../brain/evidence/evidence-transport-contract-review.json) and [static review](../brain/evidence/evidence-transport-static-review.json). No runtime tests or migration execution are claimed.
