# Guardian authority prerequisites

Migration 0012 installs the existing target guardian_user_bindings and guardian_access_grants tables. The installed closure is 51 tables across twelve migrations; the target remains 288 tables/3306 columns/959 relations. Runtime operations stay 37/1147 and seven staff modules remain partial. This is a database/privacy foundation: guardian APIs, portal discovery and verification flows are not yet released. Published migrations 0001–0011 are preserved.

A contact, family association, guardian link or matching email is not an account binding or access grant. Binding rows identify the exact guardian and tenant membership, carry a finite nonfuture verification instant and retain their immutable identity. Verification cannot move backwards. Restoring a revoked binding needs newer verification, which makes grants issued against the older verification ineligible. A membership with retained guardian bindings cannot change its account identity; the tenant-root lock serializes that check with new binding writes.

Grants reference the actual student/guardian link and the exact bound membership. New unrevoked grants require active source records and independent verifier attribution, a covered membership/verification interval and the link's school-local lifetime. Finite timestamps, positive access versions, immutable source IDs and serialized nonoverlapping unrevoked intervals protect history. Adjacent timestamp intervals use [from,to); link dates include their final day in the school's timezone. Revoked grants cannot be restored. Revocation remains possible when a parent becomes inactive; retained history is not deleted.

The closed manifest grammar admits five explicit boolean purposes: academic, attendance, communication, documents and care_summary. At least one must be true. Restrictions allow deny_academic, deny_documents and deny_contact, plus a mandatory finite review_on date. Duplicate/unknown keys, additional fields, wrong types and invalid dates fail. deny_contact restricts communication; care_summary never supplies full clinical/safeguarding records. Approved applicable domain policies must impose any further restrictions and review limits.

The private guardian_purpose_source helper rechecks current tenant/user/member/school/guardian/student/link/binding/grant state, purpose restrictions, expiry and school-local review/lifetime dates. It returns only source IDs/versions. A merged student, mismatched account, revoked source, expired review or near-expiry permission fails. Parent changes deny subsequent use immediately without rewriting historical grants.

```mermaid
flowchart LR
  Identity[Authenticated current membership] --> Binding[Explicit verified guardian account binding]
  Binding --> Link[Independently attributed active student link]
  Link --> Grant[Current purpose grant and restrictions]
  Grant --> Source[Private relationship source IDs and versions]
  Source --> Owner[Released owner policy, capability, action, field and evidence checks]
  Owner --> Projection[Approved purpose-specific projection]
```

That helper is a relationship prerequisite, not complete authorization. It proves neither a real verification process nor approved business policy on its own. No web/worker table or helper authority is granted by this migration or startup. No memberships, role assignments, approvals, proofs or guardian grants are seeded. Real contact/account proof, scoped D05/D11 approval, current capabilities and clean restricted evidence are required before an owner is released.

Corrected guardian/contact/link and contact-authority personal-field classifications and separate same-binding field clearances in canonical schema, DTO, field policy and role catalogue. Four eligible permission declarations assign no roles. A shared guardian has no school_id: future owners must derive scope from actual student links; unlinked creation requires organisation authority. School URLs and contact matches never serve as proof.

Guardian owner and portal_children task dependencies now include the actual binding/grant/source/policy/evidence tables and current-purpose rules. The grant request pins guardian_link_version and guardian_binding_version and rejects duplicate purposes. The portal uses an approved child summary rather than staff DTOs or staff role inheritance. Future APIs must register narrow receipts before release and keep owner/child/audit/event/result effects transactional.

Independent AJV validation exposed a shared generated-schema defect: after removing an entry wrapper's properties, its additionalProperties:false rejected all otherwise valid entries. The canonical builder now leaves closure on each registered oneOf branch. Actual student audit, event and policy payloads are validated against their corrected schemas. Owner-specific guardian manifests add unique-key and mandatory-review constraints without allowing arbitrary JSON.

Eight new PostgreSQL/JSON Schema fixture groups cover malformed manifests, real account/source matching, no authority from contacts, current purpose/revocation/expiry, monotonic verification, immutable membership/source identity, overlap/finite dates, school-local lifetime, original-tenant deferred validation, forced RLS, denied web/worker authority and eleven-to-twelve upgrade/replay preserving existing rows and receipts. The source-sealed checkpoint, observed counts and retained failures are recorded in [HANDOFF](../archive/HANDOFF.md). Fixtures are synthetic and provide no real provider/domain verification. External PostgreSQL concurrency/performance/TLS/restore remains open.

Next: scoped guardian staff owners and actual contact/link verification with configured restricted evidence/scanner/storage, then purpose grant/revocation and narrow portal children. Programme/grade/section owner APIs/forms and reviewed enrolment history/overlap/capacity follow. Add retained-usage adapters with those owners before removing activation's impact gate. Provider selection remains deferred.
