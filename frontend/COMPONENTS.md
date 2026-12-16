# Shared web components

Use `ui.js` for reusable native DOM components and `components.css` for their
visual rules. `style.css` contains the existing entry/workspace shell layouts;
it loads first. Keep component styling in `components.css` so individual pages
do not define another button, field, table or feedback style.

The shared palette is ink navy (`--ui-nav-bg`, the sidebar and masthead
column), indigo accent (`--ui-accent`), lavender tint, cool off-white canvas and
white. Use the `--ui-*` colour, space and radius tokens. Controls have a 44px minimum target, visible
keyboard focus, text labels and reduced-motion support. Colour supplements
status text; it does not determine permissions or business state.

All interactive buttons use the same `ui-action` geometry: a 44px target,
consistent padding, radius and focus ring. Use `primary` for the page's main
submit/next action, `secondary` for reversible navigation or cancel actions,
and `quiet` for low-emphasis controls such as password visibility. Do not add
page-local button dimensions.

## Components

| Export | Use |
| --- | --- |
| `dom(tag, text, attributes)` | Text-safe native elements with shared control/form/feedback classes. Boolean native attributes retain native behavior; ARIA false remains the string `false`. |
| `pageHeader({title, description, kicker, level})` | Page/section heading. Use level 2 for pages, 3 or 4 for sections, and 5 for nested record details. |
| `actionButton({label, onClick, variant, ariaLabel})` | Button action; defaults to type button. Variants: primary, secondary, quiet. |
| `formField(label, control, {hint})` | Visible control label with an optional linked hint. The caller owns required/validation rules. |
| `passwordField(label, options)` | Password input with an accessible, non-persistent show/hide control and optional hint. |
| `tableShell(caption, headers, options)` | Captioned native table with a shared header and empty body for permission-scoped lists that render incrementally. |
| `dataTable(caption, headers, rows)` | Native captioned table with column headers and keyboard scrolling. Cells accept text or existing DOM controls. |
| `rowActions(actions, options)` | Main row action with secondary actions under a native More disclosure; use `inlineAll:true` for compact records such as Students so View/Edit use direct icon buttons. |
| `statusBadge(status)` | Coloured status tag with a state icon, readable text and a neutral fallback. |
| `tabBar({label, items, selected, onChange})` | Shared view selector with selected state and Arrow/Home/End keyboard focus. Call `select(value)` after external route changes. |
| `viewPanels(groups, options)` | A labeled “View” button selector and matching content regions with optional lazy loaders. The owner loads the first view and disposes its requests. |
| `recordCard({title, metadata, status})` | List card returning element/body/footer and `addAction`. It returns the added button for disclosure handlers. |
| `infoCard({title, value, description})` | Summary metric or next-step card. |
| `recordFilterToolbar(options)` | Search/status form with owner-provided callbacks; it leaves short-list counts to the table caption and shows a page indicator only when pagination is active. Sort, order and rows-per-page sit behind a "Sort and rows per page" toggle; the search and primary filters stay visible. |
| `pagination(options)` | Shared accessible Previous/Next pager for server-backed tables and cursor-based lists. |
| `emptyState({title, description, action})` | Consistent empty collection guidance and an optional authorised action. |

## Loading and notifications

Student profiles reuse `tabBar` for Overview, Academics and attendance, Family,
and Fees and payments. The selector controls labeled native sections through
`aria-controls`; inactive sections are hidden, and report filters survive section
changes. Overview contains authorized student details, owner-reported active
placements, and a collapsed Record information disclosure for timestamps.
Existing-student saves return to the profile; Back to students restores the
list's filters and last loaded page within the current mounted school workspace.
Placement management remains a separate permission-scoped enrolment workflow.

The academic report shows an Achievements panel (published results at or above
90%, plus subject averages at or above 90%) computed from authorized results only.
"Print or save as PDF" prints just the report: the report root carries
`data-print-scope` and `printing-report` is applied to the body only while printing.
Filters and action buttons are hidden in print output.

`ui-feedback.js` owns `mountFeedback()`, `beginActivity()`, `notify(message,
{tone})` and `clearNotifications()`. The app mounts feedback once. The existing
API transport tracks requests, including failures, aborts and concurrent reads;
evidence transfers use the same activity counter. The only loading indicator is
the fixed top progress line. Do not add loading paragraphs, per-page spinners or
changing button labels. Keep the original button label and disable the relevant
controls during writes.

Call `notify()` only after a current owner workflow confirms a write. Toasts do
not contain secrets, expire after six seconds, pause during interaction and have
a dismiss button; error toasts remain until dismissed. Keep validation, access
and uncertain-write guidance beside its affected form so it remains actionable.
Clear notifications on session, organisation and school context changes. Use
`beginActivity()` with a `finally` release for work outside the API transport.

The `--ui-control-height`, `--ui-action-padding`, `--ui-action-font-size`, colour,
space and radius tokens in `components.css` govern the shared controls. Page
styles own placement, while buttons, tabs, tables and feedback own their visual
rules in the component stylesheet.

## Example

```js
import {dom, pageHeader, formField, actionButton} from './ui.js';

const form = dom('form', null, {'aria-label': 'Edit school name'});
const name = dom('input', null, {required: true, maxlength: 200});
const save = actionButton({label: 'Save school', variant: 'primary'});
save.type = 'submit';
form.append(formField('School name', name), save);
root.append(pageHeader({title: 'School details'}), form);
```

## Ownership and current adoption

Shared components receive only already-authorised fields. Callers own routes,
API requests, permissions, validation, retry keys, pending state, request aborts
and private-state cleanup. Do not infer write authority from a visible button,
store secrets in component caches, or interpolate private values into HTML.

All current interactive screen modules import the shared DOM/UI layer: entry,
local identity, workspace, platform onboarding, setup, staff access/invitations,
staff logins, enrolment lifecycle, account invitations/binding, guardian purpose,
restricted evidence, school operations and family portal. Guardian contacts
receive the shared constructor from setup. School and family tables use the
same table renderer. Generated API clients and routing modules remain separate.

Record the exact pages visually verified and any suite results in `STATUS.md`;
component adoption alone does not establish that every owner workflow works.
