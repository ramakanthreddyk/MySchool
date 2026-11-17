# MVP enrolment owner contract

21 October 2026. The user authorised a conservative MVP decision where the
previous catalogue lacked an enrolment-specific policy profile. This document
defines the minimum owner boundary for staff enrolment; it does not seed a
policy, entitlement, role or approval.

## Authority and policy

The owner requires current, same-binding `enrolments.<action>` and
`enrolments.view` permission plus the matching `students.enrolments.<action>`
capability within the enrolment's school. A current independently approved,
school-scoped `registry.enrolment` D10 policy using
`enrolment_lifecycle_v1` is required for every write. The policy profile must
bound allowed school states, whether future effective dates are allowed, and
the maximum effective interval; absent, expired, ambiguous or unapproved
policy denies access. No policy, grant or workflow is created by deployment.

## MVP lifecycle

- Create: only a non-merged student, active programme, draft/active section
  and active academic year in one school; starts `draft`.
- Approve: `draft` to `approved`.
- Apply: an immediate transactional command from `approved` to `scheduled` for
  a future effective date, otherwise to `active`; it returns the updated
  enrolment and the date must be inside the approved year. It is not a worker
  job.
- End: `scheduled` or `active`; a future first-excluded date retains `active`
  with an earlier `effective_to`, otherwise transitions to `ended`.
- Correct and transfer are deferred until the immutable amendment/workflow
  owner is implemented. They must not be simulated by a mutable PATCH.

Every accepted command uses a stable idempotency key and `If-Match`, locks the
actual parents, rechecks current authority and policy before commit, and writes
the state/history/audit/outbox/closed receipt in one transaction. The storage
guards in migrations 0034–0035 remain the final cross-parent, overlap and
capacity boundary.

## Responsive consumer

The staff enrolment form selects only currently accessible student, programme,
academic year and section records in its school. It clears private drafts on
context/access loss and exposes only create, approve, apply and end actions
that the current policy/authority allows.
