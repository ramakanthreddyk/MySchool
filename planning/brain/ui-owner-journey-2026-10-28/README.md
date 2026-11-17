# Local school-owner UI journey — 28 October 2026

These screenshots use synthetic, disposable accounts. `login-*` is captured
before credentials are entered, `replace-*` before a new password is entered, and
`setup-*` after authenticator setup; no password or authenticator secret is
captured. Desktop and phone login/password screenshots were inspected.

On 29 October the isolated browser journey continued through school and campus
creation after assigning a synthetic module profile and binding an already
synthetic setup policy inside the disposable fixture. These are test-only
prerequisites, not a real review or production approval. A draft school and an
active campus were created on both desktop and phone. The school form and the
resulting school/campus lists were inspected; they contain synthetic data only.

After inspecting the login screenshots, the duplicate inner “Sign in” heading
was removed, the replacement step received a clear “Set your password” heading,
and the show/hide controls became visually secondary with field-specific
accessible names. The current owner-journey check passed 1/1 on both widths,
including school and campus creation, visible required labels and denial of
unavailable school-card shortcuts. The earlier run stopped at a setup denial
before its test-only profile and policy binding were prepared.
