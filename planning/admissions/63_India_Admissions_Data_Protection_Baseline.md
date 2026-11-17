# India admissions-data protection baseline

Decision recorded 2026-10-25: admissions processing is designed for India. This is an engineering baseline for the codebase, not legal advice or a substitute for the school's counsel, data-protection contact, or statutory recordkeeping duties.

## Binding baseline

- The applicable central framework is the Digital Personal Data Protection Act, 2023 and the Digital Personal Data Protection Rules, 2025. The Act requires lawful processing, clear notice and consent where consent is relied on; it requires erasure when consent is withdrawn or the specified purpose is no longer served, unless retention is necessary to comply with law.
- A child's digital personal data requires verifiable parent or lawful-guardian consent before processing. The Rules require reasonable technical and organisational measures, including checking that the person presenting as a parent is an identifiable adult by reliable existing information, voluntarily supplied identity-and-age information, or an authorised virtual token. A staff checkbox, an unverified relationship, or a timestamp alone is not evidence.
- The product must not track, behaviourally monitor, or target-advertise to children. Admissions remains staff-entered only; no public lead form is enabled by this decision.
- The Act and Rules do not prescribe one universal numeric retention period for school admissions enquiries. Therefore the code must not claim that a statutory `N`-day period exists. Each school must independently approve a maximum retention cap and the exact purpose/end condition. Withdrawal, purpose completion, or a valid erasure request triggers the retention/redaction decision; a legal hold blocks it. Security logs have their own minimum one-year retention requirement under Rule 8, which is not a licence to retain applicant contact data for a year.
- The Rules providing the notice, consent and child-consent detail are scheduled to take effect eighteen months after their 13 November 2025 publication. This implementation will build to that standard now rather than rely on the transition period.

## Product consequences

1. The existing `IN` country value is required in the school-specific admissions policy. A policy must explicitly identify the purpose, notice version, collection fields, maximum retention cap and a responsible reviewer; none is defaulted by the application. The profile parser enforces `IN` rather than accepting an arbitrary ISO code.
2. Before any enquiry route opens, a consent-evidence owner must seal: the notice version, stated purpose, adult representative identity/authority source, consent/withdrawal decision, time, reviewer/verification source and its immutable audit record. The evidence itself remains private and is not returned through enquiry reads.
3. A child enquiry cannot be created until the owner proves verifiable parent/lawful-guardian consent. Existing independently verified guardian/account evidence may be reused only when it satisfies the exact school, person, purpose and current-status checks; it must never be inferred from an installed link or contact record. Provider-backed identity/DigiLocker is deferred, so it cannot be silently simulated.
4. Retention policy and legal-hold owners must be released before enquiry collection. An enquiry must pin the effective policy version and consent evidence; expiry/redaction must run transactionally with the category hold lock and record an auditable outcome.

## Sources

- [Digital Personal Data Protection Act, 2023 (MeitY Gazette PDF)](https://www.meity.gov.in/static/uploads/2024/02/Digital-Personal-Data-Protection-Act-2023-1.pdf), especially sections 5, 6, 8 and 9.
- [Digital Personal Data Protection Rules, 2025 (Gazette notification G.S.R. 846(E))](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf), especially rules 3, 8, 9, 10 and 14.
- [DPDP commencement notification G.S.R. 843(E)](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf).

## Deliberately unresolved

The school must still designate its data-protection contact, choose the lawful evidence/identity-verification path, approve a maximum enquiry-retention cap and obtain legal confirmation of any education-, state- or sector-specific records law. No migration, route or runtime grant is released by this document.
