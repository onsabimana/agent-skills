# QA tooling

All browser work uses the repo's own `@playwright/test` (nothing to install),
attached to the user's Chrome over CDP. Scripts are throwaway `.mjs` files kept
in `docs/qa-report/<slug>/scripts/` and run from the repo root so
`@playwright/test` resolves:

```bash
cd ~/sa/stylearcade && node --input-type=module < docs/qa-report/<slug>/scripts/batch-1.mjs
```

Helper modules imported by a script must load Playwright with
`createRequire(process.cwd() + '/package.json')('@playwright/test')` — a bare
import from a file outside the repo root fails to resolve.

## Browser (Chrome over CDP)

Check: `curl -s --max-time 2 http://127.0.0.1:9222/json/version`. If nothing
answers, ask the user to start a dedicated profile (Chrome refuses CDP on the
default profile) and log in to every env in scope:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --remote-debugging-port=9222 --user-data-dir=/tmp/sa-qa-profile \
  https://<env> https://<comparison-env>   # or http://localhost:3000 for a local run
```

The profile persists in `/tmp/sa-qa-profile`, so logins survive between runs.

Base script:

```js
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const out = 'docs/qa-report/<slug>'
for (const d of ['screenshots', 'evidence', 'downloads']) mkdirSync(`${out}/${d}`, { recursive: true })

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
const context = browser.contexts()[0]
const page = await context.newPage() // own tab: never drive the user's tabs
await page.setViewportSize({ width: 1920, height: 1080 })

// capture what the UI receives
const captured = []
const consoleErrors = []
page.on('console', m => m.type() === 'error' && consoleErrors.push(m.text()))
page.on('pageerror', e => consoleErrors.push(String(e)))
page.on('response', async r => {
  if (!/\/api-[a-z-]+\//.test(r.url()) || r.request().method() === 'OPTIONS') return
  let body
  try { body = await r.json() } catch { body = undefined }
  captured.push({ url: r.url(), method: r.request().method(), status: r.status(), body })
})

const save = (id, env, data) =>
  writeFileSync(`${out}/evidence/${id}-${env}.json`, JSON.stringify(data, null, 2))
const shot = (id, env, n = '') =>
  page.screenshot({ path: `${out}/screenshots/${id}-${env}${n ? `-${n}` : ''}.png`, fullPage: true })

// ... checks ...

await page.close()
await browser.close() // disconnects only; the user's Chrome stays open
```

Waiting: after navigation, `waitForLoadState('networkidle')`, then wait for the
screen's content (rows present, spinner gone) with a locator. Prefer
user-facing locators (`getByRole`, `getByText`, `getByLabel`) and
`data-testid` where present. Never use fixed sleeps as the only wait.

Auth problems (redirect to login, 401 on `/api-users/.../user-info`): stop and
ask the user to log in again in that profile. Don't retry in a loop.

Headless fallback (only if the user agrees): see
`.agents/skills/frontend-ui-junk/SKILL.md`, "Validation preflight", mode B.

## URL-encoded report state

Products and Rollups reports keep their whole request in `req=`
(base64url gzip JSON). Building URLs is faster and more repeatable than
clicking:

```bash
S=~/.pi/agent/skills/qa-run/scripts/report-url.mjs
node $S decode '<url>' > req.json          # inspect / edit query, rollupsConfig, sort
node $S encode '<url>' req.json            # same URL with the edited request
node $S rehost '<url>' j                   # same report on the comparison env (short name, host or localhost)
node $S tenant '<url>' demo3               # same report for another tenant
```

Always start from a URL produced by the hand-off or the UI; read field ids
from a decoded URL, never invent them. Click through the real UI at least
once per screen to confirm a URL-built state is what a user would get.

Other screens: use whatever URL params they expose (look at the address bar
after setting things up in the UI). Otherwise click.

## Reading values

- **From responses:** filter `captured` by URL/method and read the payload.
  Most reliable for numbers.
- **From the DOM:** read the grid cells/labels the user sees, for formatting,
  rounding, blank vs 0, and what's actually rendered.
- Record both when they could differ; compare with a tolerance only for the
  rounding shown in the UI.

## API with the logged-in session

For data discovery or permission checks, reuse the app's own request headers
rather than building auth yourself:

```js
// register before navigating, then trigger any page load that calls the API
const reqPromise = page.waitForRequest(r => r.url().includes('/api-') && r.method() === 'GET')
await page.goto('<app url>')
const headers = await (await reqPromise).allHeaders() // contains the auth header; never print or save it
const res = await page.evaluate(async ({ url, headers }) => {
  const r = await fetch(url, { headers })
  return { status: r.status, body: await r.text() }
}, { url: '<api url>', headers })
```

Only GET requests unless the plan includes a write. Strip auth headers before
saving evidence.

## Downloads (exports)

```js
const [download] = await Promise.all([
  page.waitForEvent('download'),
  page.getByRole('button', { name: /export/i }).click(), // then pick the format
])
const file = `${out}/downloads/${id}-${env}-${download.suggestedFilename()}`
await download.saveAs(file)
```

CSV: parse with a simple splitter in the script (watch quoted commas). XLSX:
check if `xlsx`/`exceljs` exists in the repo's `node_modules`
(`ls node_modules | grep -i -E '^(xlsx|exceljs)$'`); if not, mark
content checks `human`. PDF: open the file in a new tab and screenshot, or
`human`.

## Multiple tabs

```js
const a = await context.newPage(); const b = await context.newPage()
// act in a, then reload or wait in b, assert in b
```

## Multiple users / roles

One CDP Chrome = one logged-in user per env. For another role, ask the user to
start a second profile on another port and log in as that user:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --remote-debugging-port=9223 --user-data-dir=/tmp/sa-qa-profile-<role> https://<env>
```

Then `connectOverCDP('http://127.0.0.1:9223')`. Record which user each check
ran as. Never ask for passwords.

## Timings

```js
const t0 = Date.now()
await page.getByText('<thing that appears when done>').waitFor()
const ms = Date.now() - t0
```

Run each timing at least 3 times per env, report the median and all runs.
For a deeper look, `browser.startTracing(page, { path, screenshots: true })` /
`browser.stopTracing()` and give the trace path to the user.

## Viewports and visual

`page.setViewportSize({ width, height })` per size; screenshot both envs at the
same size and state. Use `locator.screenshot()` for one component.

## Dev MCP

Call dev MCP tools from `codemode` (`mcp__style_arcade_mcp_dev`). Discover tools
with `describeNamespace('mcp__style_arcade_mcp_dev')`. Use it for test-data
discovery (find products matching a condition) and for testing MCP features
themselves. Never use `mcp__style_arcade_mcp_prd` unless the user explicitly
asks.

## Human checks

Open the exact state in a tab the user can see, then ask one short question:

> **B4 (test4, demo4):** I've opened Rollups in the "QA B4" tab. Does the total
> row equal the sum of the channel columns? (yes / no + what you see)

Record the answer verbatim in the check's evidence. Batch human checks where
possible so the user isn't interrupted for each one.

## Slack and ClickUp

- Slack (read only): token at `tools/credentials.json5` → `slack.userToken`.
  `conversations.history` / `conversations.replies` with `channel` and `ts`
  from the message link (`p1793593683341149` → `1793593683.341149`).
- ClickUp (read only): `tools/credentials.json5` → `clickup`. Read the task's
  description, acceptance criteria, checklists and comments.
- Load credentials inside a script into variables; never print them.
