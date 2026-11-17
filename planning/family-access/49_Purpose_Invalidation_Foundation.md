# Shared purpose invalidation

2026-10-20. Internal implementation preparation for account lifecycle, following document 48. No new public operation is released in this slice.

`backend/registry/purpose-invalidation.mjs` now owns the bounded transactional grant invalidation used by link restriction and revocation. It locks the actual source and at most 1001 grant rows, rejects more than 1000 before writing, permanently sets every unrevoked grant's revocation timestamp, increments access and row versions, and records the existing registered history/audit/event using the grant's actual link school. Conditional updates and a final remaining-grant check fail closed. There is no effective-date filter: future and expired grants are invalidated too. Previously revoked grants retain their original history and versions.

The internal binding path derives the guardian and membership from an actual locked binding, checks its expected version and requires revoked status. Its selection joins actual guardian links and matches both guardian and membership. Another guardian's grants for the same member, or another member's grants for the same guardian, are excluded. This path does not change binding status or grant permission. Its future owner must use the same SERIALIZABLE transaction for current authority, binding transition, invalidation, history and command outcome.

The existing link lifecycle owner calls this helper within its existing authorized, policy-pinned command transaction. Its external routes, authority, policy, receipts and state transitions are unchanged.

Account revocation/renewal remains unreleased and physically blocked by migration 0021. Releasing it still needs a reviewed canonical operation, current authority that permits safe revocation of inactive sources, closed policy-pinned retry semantics, a forward SQL transition guard, command/history/audit/event integration and responsive typed controls. Renewal additionally needs a fresh independently reviewed claimed invitation, append-only proof generations and permanent invalidation of prior purposes. No purpose or portal owner is released here.

All twelve reviewed contract hashes and twenty-one migration hashes are unchanged; the reviewed brain snapshot is therefore retained. Inventory remains 55/292 tables, 77/1158 operations, twenty-one migrations and twelve partial staff modules. No broad task is marked done.

Validation is limited to changed-module syntax, independent OpenAPI parsing and structural contract/DAG checks. Source/task hashes and exact comparisons are recorded in [the static review](../brain/evidence/purpose-invalidation-static-review.json). Functional, SQL, concurrency and browser testing remains deferred by user instruction; there is no new runtime checkpoint. Direct legacy binding fixture maintenance from document 48 remains outstanding.
