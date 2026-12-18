# QA playbooks

A change usually has more than one type (e.g. a new metric = number
correctness + regression + export). For each type: what to verify, the edge
cases to add when the hand-off misses them, and how to verify.

## 1. Feature behaviour (UI interaction)

New or changed controls: drawers, forms, pickers, grids, buttons, keyboard,
copy/paste, drag and drop, tooltips, loading states.

- Verify each step's action → expected result, with concrete values.
- Edge cases: empty/zero/blank input, very large values, invalid input and its
  message, cancel/revert, double-click/submit twice, rapid repeat, keyboard-only
  path (Tab/Enter/Escape/arrows), loading and error states, long labels and real
  data (long product names, many sizes), switching item/channel/tenant while
  open (state must reset), feature off (flag/beta toggle off) looks like before.
- Verify: Playwright actions + DOM assertions, screenshots before/after.

## 2. Number / metric correctness

New metrics, calculation changes, totals, LY/time comparisons, daily vs weekly.

- Verify the rule stated in the hand-off (e.g. `a = b × c`) on real values, and
  agreement with the source of truth named (other screen, other metric, the
  comparison env, the arithmetic).
- Edge cases: totals and subtotals = sum of rows (for additive metrics);
  ratios/percentages recomputed, not summed; zero denominators; no data → blank
  vs 0 as specified; first/last week, current week, future weeks, week 53,
  calendar week start not Monday; daily-data vs weekly-data tenant; single vs
  multiple channels/stores/sizes; merged/combined channels; currency per
  channel; same value on every surface (Products tab, PDP, Rollups, Dashboard,
  forecast grid, export).
- Verify: read numbers from the responses the UI received and from the
  rendered grid; compute expected values in the script; record both.

## 3. "Nothing is changing" regression / parity

Refactors, library upgrades, performance or infra changes, deployment changes.

- Verify: the same pages, reports and actions give the same result on the
  change env and the comparison env.
- **Needs a comparison env.** If none is named, this type can only be a smoke
  test (pages load, no errors, numbers internally consistent); say so in the
  plan and ask whether the user wants to name one.
- Build a parity matrix: tenants in scope × key screens (PLP list/image view,
  PDP, Rollups, Dashboard, Range Plan tabs, Forecasting, Reorder, WSSI, Admin)
  × a few representative reports (filters, time ranges, group-bys).
- Edge cases: large tenant, daily-data tenant, tenant with unusual config
  named in the hand-off, filters/search/sort, exports, saved views, reload and
  back/forward navigation, console errors.
- Verify: identical URLs on both envs; diff captured response payloads and
  visible values; screenshot pairs; list every difference as fail or
  `needs-decision` (if it might be intended).

## 4. Permissions, roles and security

User roles, channel-level permissions, sharing, private/shared/template views,
tenant isolation, pentest fixes.

- Verify the rule table per role: allowed actions succeed, denied actions are
  hidden in the UI **and** rejected by the API.
- Edge cases: root vs owner vs standard user, user with multiple roles (union),
  another tenant's data, another user's private items, direct URL to a denied
  page, API call with a denied user's session, responses not leaking data the
  user can't see (e.g. emails, other channels), error messages that don't
  reveal existence (enumeration).
- Verify: needs one browser profile/session per user (ask the user to log in,
  see tooling.md → Multiple users). Check response bodies, not just the UI.

## 5. Export and download

CSV, Excel, PDF, images, documents, reorder/RP exports.

- Verify: file downloads, opens, has the expected columns, order, row count,
  and values matching the grid (including totals/subtotals and blank cells).
- Edge cases: large export (limit), cancel mid-way, two exports in a row,
  images in PDF, special characters/currency/dates, string-like numbers (PO
  numbers, product codes with leading zeros), comparison env same file.
- Verify: Playwright `waitForEvent('download')`, save to `downloads/`, parse
  CSV/XLSX in the script; PDF → screenshot pages or `human`.

## 6. Persistence and state

Local storage settings, saved views, URL sharing, multi-tab sync, concurrency.

- Edge cases: reload, close/reopen, navigate away and back, open the URL in a
  new tab, two tabs editing the same thing, switch product/channel/tenant,
  logout/login, clearing a saved value.
- Verify: actions in one tab, assertions in another (tooling.md → Multiple
  tabs).

## 7. Performance

Load speed, slide-in speed, large dashboards, caching.

- Verify against the hand-off's target or, if one is named, the comparison env: same action,
  same data, timed on both, at least 3 runs each, report median.
- Edge cases: cold vs warm (cached) load, large tenant, many widgets/products,
  navigating back to a loaded page, memory growth over many items if relevant.
- Verify: timings from Playwright (navigation → content visible), long tasks,
  optionally a trace (tooling.md → Timings).

## 8. MCP / Claude features

MCP tools (saved views, rollups, time-range parsing, report links, codemode).

- Verify by calling the dev MCP tools directly (codemode,
  `mcp__style_arcade_mcp_dev`) with the inputs the hand-off describes, and for
  natural-language behaviour, with several phrasings a user would type.
- Edge cases: no exact match → closest results; ambiguous or relative time
  ("last 4 weeks", "this season", week 53); another user's private items and
  another tenant's items not returned; duplicate names rejected; links in the
  answer open the right report in the app (open them in Chrome); results match
  the app for the same query.
- If the feature is only reachable through Claude Desktop, mark those checks
  `human` and give the user exact prompts to try.

## 9. Ingest / data and tenant config

New dimensions, ingest config flags, daily data, timezone, data model changes,
app.json / tenant config driven behaviour.

- Verify: the config flag in the hand-off is set on the tenant (read it from
  the admin UI or API); the behaviour appears only where it's enabled; a control
  tenant without the flag is unchanged.
- Edge cases: entities that change state mid-period (e.g. store becomes
  comparable), boundary weeks, warehouses / items with no store or sales, all
  time vs date range, combinations of filter values adding up to totals.
- Running an ingest or changing config is a data write: only if the plan says
  so and on a dev env; otherwise ask the user to do it and mark the dependency.

## 10. Visual / layout / responsive

Redesigns, component library migrations, sharing app, print views.

- Verify: screenshots at 1920×1080 and the sizes the hand-off names (and 1366×768,
  tablet width if responsive), compared with the comparison env if one is
  named, otherwise against the hand-off's screenshots/description.
- Edge cases: long text, many items, empty state, dark/odd data, hover and focus
  states, dialogs and popovers position.
- Verify: mostly `visual`; ask the user (`human`) where taste matters.
