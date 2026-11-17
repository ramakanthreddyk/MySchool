# Isolated UI audit — 28 October 2026

These screenshots contain synthetic fixture data. They are browser observations,
not production, real-user or release evidence.

- `setup-desktop.png` and `setup-phone.png`: signed-provider fixture started at
  a school setup deep link. After sign-in it landed at `/select-tenant` and
  displayed the overview, not the requested setup page. The phone screenshot
  also shows sticky mobile navigation overlapping the empty-state area at that
  scroll position. Review interaction, focus visibility and layout at multiple
  scroll positions before deciding a fix.
- `family-empty-desktop.png` and `family-empty-phone.png`: isolated family
  component in an artificial test page after the current empty result. The
  component is appended to the anonymous fixture page solely for the browser
  test; this is not an actual signed-in family workspace.

`node --test tests/ui-workspace-diagnostic.mjs` completed 1/1: it captured both
workspace screens and logged the observed redirect, empty setup root and no
page errors. It is an observation, not a passing deep-link assertion.
`node --test tests/browser/family-portal.test.mjs` completed 1/1 for desktop and
phone after updating its obsolete empty-state expectation. It exercised fixture
empty, denied, expired and disposed states; it does not prove a real guardian
identity/proof journey.

The frontend sends managed sign-in to `/select-tenant`; the backend validates
return paths against a fixed allowlist both before and after provider login.
Restoring a requested deep link requires a reviewed, constrained route contract
and open-redirect/access-loss tests; never relax that allowlist indiscriminately.

## Follow-up fix

`setup-fixed-desktop.png` and `setup-fixed-phone.png` show the restored setup
route and normal-flow phone navigation after the source fix. The test checks
recognised-route restoration, one-time clearing, rejection of an external path,
and denial of an organisation outside the synthetic account's memberships. The
backend return allowlist is unchanged. The fixture's basic session still sees
the setup assurance/policy message; this does not establish a successful setup
write. The phone screenshot was inspected: navigation no longer covers the
setup content in this view.

## Workspace layout review

The `setup-fixed-*` screenshots were refreshed after a further UX pass. On
phone the navigation is now before workspace content, the duplicate dark
organisation banner is hidden, and the selected organisation control remains
visible. On both widths the redundant setup heading is hidden inside the
workspace, and the context heading is aligned without the extra eyebrow or
status-box treatment. Both screenshots were inspected; they show a basic
synthetic session stopped at an assurance/policy message, not a populated
school setup journey. The focused diagnostic passed on the final layout source.
Other screens, populated lists and keyboard/screen-reader journeys still need
their own visual and interaction review.
