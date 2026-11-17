# Platform Admin First: Multi-School Model Plan

## Goal
A platform administrator onboards a school administrator who can manage two schools as separate entities under one organisation.

## Scope
- Keep the start page clean and move signed-in authentication controls into Settings.
- Preserve organisation-first access model.
- Support one school admin managing multiple schools independently.

## Platform Admin First Flow
1. Platform admin signs in with strong authentication.
2. Platform admin creates school-admin login.
3. Platform admin creates reviewed organisation.
4. Platform admin assigns module profile for that organisation.
5. School admin signs in and sees one organisation.
6. School admin creates School A and School B under the organisation.
7. School admin manages each school independently (setup, staff actions, student lifecycle).

## Current Gaps Found
1. Runtime seed baseline had no deterministic multi-school data.
2. Signed-in auth controls were mixed into the start card instead of Settings.
3. School-level separation is data-model ready, but role/capability provisioning per school still depends on approved bindings/policies.
4. Need explicit validation that same admin can access both schools without cross-school leakage.

## Implemented In This Slice
1. Added idempotent seed extension to create two schools (`E2E-S1`, `E2E-S2`) under one seeded organisation.
2. Added Settings section and moved signed-in auth controls there; start card stays focused on sign-in/org selection.
3. Updated onboarding guidance copy to state that one administrator can manage multiple schools as separate entities.

## Next Steps (Execution Order)
1. Platform admin journey hardening:
- Verify onboarding + profile assignment produce the exact school-admin visibility expected.
2. School-admin two-school permissions:
- Confirm school admin has required setup permissions for both schools.
- Add/verify school-scoped role bindings and capability grants per school.
3. Isolation verification:
- Add focused checks that School A actions do not mutate School B resources.
- Add UI checks for clear school context in setup and operations screens.
4. Settings completion:
- Keep password/MFA/sign-out in Settings only for signed-in users.
- Leave sign-in controls on start card only when signed out.

## Acceptance Checks
1. School admin can view and open both schools.
2. Setup and operations run independently per school.
3. No cross-school write/read leakage.
4. Re-running seed is duplicate-safe and does not multiply users/org/schools/bindings.
