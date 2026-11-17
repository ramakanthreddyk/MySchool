# 04 — Service and publication flows

## S01 — Admissions and enrolment handoff — R2

**Actors:** public applicant, admissions officer, academic reviewer, registrar. **Owner:** Admissions until Students accepts the enrolment command.

Enquiry → application draft → submitted → completeness review → evaluation → waitlisted/offered/rejected → offer accepted/expired/withdrawn → enrolment pending → enrolled.

1. Public form creates an enquiry only, with abuse controls and minimum data.
2. Applicant verifies contact and uploads requested evidence through restricted links.
3. Staff check duplicates, completeness, eligibility and capacity under agreed admission rules.
4. Approve a dated offer with conditions, acceptance deadline and any reservation policy.
5. Acceptance fulfils conditions, including deposit policy if applicable; payment does not itself create enrolment.
6. A uniquely keyed handoff creates/reuses the reviewed student and enrolment through Students.

**Alternatives:** sibling application, withdrawn application, expired offer, waitlist promotion, capacity changed after offer, rejected evidence and failed payment. Track provisional capacity reservations with expiry; distinguish them from active placements. Retain unsuccessful applications according to policy.

**Acceptance:** retried acceptance creates one enrolment; an accepted offer with blocked conditions remains visibly pending; applicants cannot see internal evaluation; enquiry never creates a role or unrestricted account.

## S02 — Notices, delivery and acknowledgement — R1C

**Actors:** authorised sender, approver for sensitive/public notices, recipients. **Owner:** Communication.

Draft → audience preview → approval when required → scheduled → dispatching → completed/completed_with_failures/cancelled.

1. Select purpose, scope, channels, language and whether acknowledgement is required.
2. Preview audience size and exclusion reasons without exposing forbidden recipients.
3. Store audience selection/snapshot evidence, then recheck recipient eligibility and contact restrictions at dispatch.
4. Apply quiet hours, preferences and purpose-specific channel rules. Mandatory/emergency exceptions need approved policy.
5. Track queued, accepted by provider, delivered, failed and acknowledged as distinct statuses.
6. Retry transient failures within defined limits; permanent failures become contact-review tasks. Escalation to another channel follows policy and avoids duplicate urgent alerts.

Cancellation stops unsent jobs but cannot recall sent messages. Corrections send a clearly identified follow-up. Sensitive content uses authenticated portal links rather than unrestricted message attachments.

**Acceptance:** changed guardian restrictions suppress pending delivery; no other family appears in recipient headers; provider acceptance is not shown as read; unpaid-fee reminders recheck balances immediately before dispatch.

## S03 — Parent cases and meetings — R2

**Actors:** verified guardian/student where eligible, case officer, assigned staff, restricted specialist. **Owner:** Parent service.

Case: `submitted → triaged → assigned → in_progress → awaiting_response → resolved → confirmed/closed`; explicit reopen and escalation routes. Define response timers, ownership, severity, confidentiality and handover. Internal notes and family-visible responses are distinct fields/records.

Meeting: request → available slots → confirmed → attended/no_show/cancelled → follow-up. Validate staff availability, timezone and participants' authority; calendar integration is optional. Meeting recordings are excluded until a specific consent/retention policy exists.

Re-enrolment intention records confirmed/undecided/declined statements with date and source; it is not an automatic placement or an inferred withdrawal risk fact.

**Acceptance:** case assignment grants bounded access; HR/health allegations route to authorised staff; departure reassigns open commitments; resolution includes accountable action and family confirmation or a documented closure rule.

## S04 — Learning and feedback — R3

Teacher drafts versioned resource/assignment → validates audience and due date → publishes → student submits → teacher reviews → feedback released → archived. Preserve attempt versions and author attribution. R1 reports do not depend on a full learning-management module.

**Alternatives:** late submission, extension, resubmission, withdrawn assignment, inaccessible attachment, teacher substitution and interrupted upload. A published revision states whether existing submissions need action. Academic integrity rules require school policy; automated scoring/AI feedback is outside initial scope.

**Acceptance:** students see only assigned published materials; feedback drafts stay private; substitutes receive only the intended assignment scope; an upload failure cannot falsely show submission complete.

## S05 — Private media, consent and publication — R2

**Actors:** uploader, moderator, verified consenting authority, public-content approver. **Owners:** Media for asset/consent; Website for placement of approved content.

Upload request → private quarantine → validation/scanning → private approved asset → selected audience grant. Public use adds identification/consent review → approved public version → published → revoked/superseded.

Consent records identify subject, authority, purpose, audience, asset/category coverage, effective dates and revocation. School policy decides whether group photos require every identifiable subject's permission and how conflicting guardian authority is resolved; default is to withhold disputed public publication.

Revocation immediately removes public references, invalidates controlled caches and cancels scheduled publications. Third-party copies cannot be guaranteed erased; public-use information must accurately explain this limitation. Private retention is a separate policy decision.

**Acceptance:** pending scan blocks download/publication; originals, thumbnails and tags use the same restrictions; public metadata excludes unnecessary location data; stale approval cannot override revoked consent; revocation has tracked removal status.

## S06 — School website and domains — R2

Draft page → preview → reviewer approval → scheduled/live → archived. Public content consumes approved projections, never private module tables. Staff profiles require a deliberate public field selection. Admissions forms hand off to S01.

Domain flow: requested → ownership verified → certificate/routing ready → active → retired. Record responsible owner, renewal and failure alerts. Preview links must not reveal private content and must expire when intended.

**Acceptance:** unauthorised editor cannot publish; approval invalidates on material edit; broken domain/certificate status is visible; withdrawing media removes website references; publication rollback selects a valid prior public version, not a revoked asset.

## S07 — Issued documents and verification — R1B–C

Template draft → reviewed → approved version. Source owner requests document from an approved snapshot → rendering pending → issued/failed → superseded/voided when applicable. Retry uses the same issuance identity to avoid duplicate numbers.

Verification uses unpredictable revocable tokens and returns minimum necessary validity information. Decide whether each document type has public verification, authenticated verification or no online verification. Do not expose student identity merely because a reference number is guessed.

**Acceptance:** template changes do not rewrite issued documents; failed rendering is visible; correction links old/new versions; verification reveals no draft, salary or confidential notes.

## S08 — Operational and group reporting — basic R1, group R4

Define metric owner, formula, scope, source records, time basis, exclusions and freshness. Authorised user requests report → approved projection/query → asynchronous job if needed → permission recheck → expiring result download. Large exports have explicit approval/limits.

**Acceptance:** totals match source definitions; stale projections display timestamp; revoked access blocks new downloads; cross-school aggregation requires group scope; reports do not bypass confidential-field restrictions.
