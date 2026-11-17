# Phase 2 — family access and school expansion

Status: in progress. See [the implementation review](../archive/reviews/56_Phase2_Implementation_Review.md) for observed behavior, gaps and current evidence.

Latest slice: [staff family-access management](../family-access/58_Staff_Family_Access_Management.md)
adds the bounded reviewer context and responsive purpose grant/revoke controls.

This phase adds the next product layer alongside remaining MVP integration
repairs. Work is dependency ordered:

1. **Verification and consent foundation** — verified guardian contacts and
   links, evidence references, revocation and purpose-specific consent.
2. **Purpose management and guardian portal** — child-scoped grants, academic,
   attendance, communication and document projections, with immediate
   revocation and no staff-role inheritance.
3. **Admissions and offers** — enquiries, applications, evidence review,
   capacity reservations, offers, acceptance and controlled student handoff.
4. **Commercial and operations** — platform billing, optional school fees,
   transport, communications and delivery/acknowledgement history.

The existing migrations 0012–0014 contain the guardian authority foundation;
Phase 2 must implement and test their owner APIs and screens rather than add
duplicate tables. Provider selection remains deferred. Each slice requires
runtime PostgreSQL/RLS evidence, responsive browser evidence, updated typed
contracts and a handoff entry before it is called complete.

The first implementation slice is guardian verification and purpose-grant
owner commands. It must not create membership, payer authority, consent or
clinical access implicitly, and must deny portal reads when a link, account,
purpose or source school is no longer current.
