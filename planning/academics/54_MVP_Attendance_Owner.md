# MVP attendance owner contract

22 October 2026. This conservative MVP decision authorizes the attendance
owner without creating a policy, role, capability or approval.

## Authority and policy

Every command requires a current same-binding school-scoped
`attendance_sessions.<action>` permission, matching
`attendance.attendance_sessions.<action>` capability, and current independently
approved school-scoped `attendance.session` D12 policy using
`attendance_session_v1`. Corrections additionally require
`attendance.correction` D13 `attendance_correction_v1`. Missing, expired,
ambiguous or unapproved policy denies the command.

## MVP lifecycle

- Generate creates one open section session and a roster only from the exact
  enrolled learners effective on the selected school-local date.
- Mark updates only open-session roster entries with per-entry versions.
- Submit changes open to submitted after every roster item has an entry.
- Correct is available only for a submitted session under D13; it appends an
  immutable amendment and preserves the prior entry code.

All commands lock actual parents and rows, recheck current authority/policy,
and atomically write the owner state, history, audit, outbox and closed
id/version receipt. No generic attendance child CRUD, portal exposure,
automatic guardian notice, absence follow-up automation, lock or cancellation
is part of this MVP slice.
