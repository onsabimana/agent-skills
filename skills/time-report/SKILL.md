---
name: time-report
description: >
  Generate a management time report for any date range. Pulls data from all
  connected sources (GitLab, ClickUp, Calendar, git), enriches each work item
  with a one-liner value statement drawn from docs/proposals, docs/tickets and
  docs/rnd, estimates hours, targets 8 defensible hours per weekday, marks gaps
  needing user input, and saves the report to docs/reports/.
  Use when the user asks for a "time report", "report for management",
  "account for my week/today/yesterday", or gives a date range.
---

# Time Report

Generate a management-facing time report. The audience is management — the report
should prove the work was useful, not describe implementation details.

## Contract

**Input** — any natural date expression, or nothing:

| What the user says | Translates to |
|--------------------|---------------|
| nothing / "this week" | Monday of current week → today (if today is Monday, use last Monday) |
| "today" | today only |
| "yesterday" | yesterday only |
| "last N days" / "last 2 days" | last N days including today |
| "last week" | last Monday → last Friday |
| "2026-11-07 to 2026-11-09" | exact inclusive range |
| "from Monday" / "since Monday" | this week's Monday → today |

**Output** — `docs/reports/report-YYYY-MM-DD-to-YYYY-MM-DD.md` (single-day reports use
`report-YYYY-MM-DD.md`). Show the draft first, then save on confirmation.

---

## Workflow

### Step 1 — Resolve the date range

Map the user's input to one of these `enrich.js` flag combinations:

| Input | Flag |
|-------|------|
| "today" | `--today` |
| "yesterday" | `--yesterday` |
| "last N days" | `--last N` |
| "last week" | `--from YYYY-MM-DD --to YYYY-MM-DD` (Mon–Fri of last week) |
| exact range | `--from YYYY-MM-DD --to YYYY-MM-DD` |
| single date | `--date YYYY-MM-DD` |
| nothing / this week | *(no flags — enrich.js defaults to current week Mon → today)* |

To compute dates that depend on today's date (e.g. "last week", "last Monday"),
run: `date` to confirm today, then calculate.

Announce before running: "Generating report for Monday DD.MM – Day DD.MM."

### Step 2 — Run enrich.js

> **Tool location:** the reporting tool is personal and never committed. It lives in the
> git-ignored folder `tools/misc/time/.data/` of the stylearcade repo, so it survives
> branch switches and works from **any branch**. The folder is self-contained (its own
> `sources/`, `blocks.js`, `bedrock.js`, `credentials.js`, …) and does not use the
> committed `tools/misc/time/*` files. It only needs the repo's `node_modules`,
> `ts-packages/dist` (built) and `tools/credentials.json5`.
> Run it from the stylearcade repo root. If `tools/misc/time/.data/enrich.js` is missing
> (e.g. fresh clone), stop and ask the user to restore it. Do not use
> `tools/misc/time/time.js` instead.

```bash
node tools/misc/time/.data/enrich.js [flags]
```

This is the single command that does everything:
- Fetches timeline data for each date (git, GitLab, ClickUp, Calendar)
- Resolves ticket context
- Scans `docs/proposals/`, `docs/tickets/`, `docs/rnd/` for matching docs
- Calls Haiku to write value statements per work item
- Estimates hours and flags weekday shortfalls
- Assembles the full markdown report
- **Writes the file directly to `docs/reports/`**

The saved filename is printed to stderr: `✓ Report saved to docs/reports/report-YYYY-MM-DD-to-YYYY-MM-DD.md`

Read the saved file and present its contents to the user.

### Step 3 — Present and fill gaps

1. Show the full draft in the chat.
2. Call out every `[! NEEDS CONTEXT]` line — ask the user what to put there.
   Fill in their answers inline.
3. If any day has a shortfall note (`⚠️ Xh short`), ask the user:
   "What else did you work on that day? (reviews, research, Slack, planning…)"
   and add those items to the day.

### Step 4 — Confirm

Tell the user the saved path (`docs/reports/report-YYYY-MM-DD-to-YYYY-MM-DD.md`) and ask if they want any further edits.

---

## What enrich.js produces

Each day section looks like:

```markdown
## Wednesday 13.11

- [1h] Meetings (standup, product sync)
  - Aligned on forecasting v2 scope; confirmed static cache approach is greenlit.
- [3h] ⚙️ [SA-58512](https://app.clickup.com/t/...) FC Metrics — remove render from read path
  - Removed synchronous rendering from the read path, cutting rollup latency by ~60%.
- [2h] ✅ [SA-58356](https://app.clickup.com/t/...) Drop forecast-only products
  - Eliminated phantom rows in retailer rollup output, fixing a long-standing data quality bug.

**Total: 6h**

> **[! NEEDS CONTEXT]** 2h unaccounted. Add anything not captured above:
> async Slack/email, code reviews, reading/research, ad-hoc debugging, planning.
```

---

## Formatting rules (for manual fixes after enrich.js output)

- Date headers: `## Weekday DD.MM`
- Hours: `Xh` or `X.Xh` — never `X.0h`
- Ticket links: from ticket context (`[SA-NNNNN](url)`)
- Value statements: one sentence, active voice, ≤ 15 words
- Do not add timeline detail (raw commits, event-by-event) — checkboxes only
- Do not fabricate hours
