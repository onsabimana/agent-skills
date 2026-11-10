---
name: qa-blurb
description: >
  Write the QA hand-off message sent to the tester when a change is ready for QA:
  environment, ticket link, user-facing context of what changed, and numbered
  how-to-test steps with concrete expected results. Use when the user asks for a
  "QA blurb", "QA notes", "hand-off for QA", or "what do I send to QA" for a
  ticket, branch or MR.
---

# QA Blurb

Write a short, Slack-ready message that lets a tester verify a change without
reading the code. It describes what the user will see and how to check it,
never how it was implemented.

## Contract

**Input** — gather from the conversation, the ticket, the MR/branch diff and its tests:

- **Tester** — who it's for (e.g. `@Steph`).
- **ENV** — where to test (e.g. `zero.dev.stylearcade.com`).
- **Ticket** — the ticket URL (e.g. `https://app.clickup.com/t/6904933/SA-54518`).
- **The change** — what behaviour changed, fixed, or was added.

If the tester, env or ticket is missing, ask for it. Do not invent URLs or names.

**Output** — the message as plain text, ready to paste into Slack, saved to
`docs/qa-blurb/<slug>.md` relative to the project root (e.g.
`docs/qa-blurb/forecast-rollup-visibility.md`). The user may override the path.
Leave `<Tester>`, `<environment>` and `<ticket url>` placeholders in the file if
they're not known yet.

Show the draft to the user before they send it.

## Template

Use this structure exactly:

```
@<Tester>

ENV: <environment>

Ticket: <ticket url>

Context:
<One or two sentences: where in the app the change is, and what the user now sees or can do.>

 - <One behaviour per bullet, in user terms.>
 - <Include rules the tester should verify, e.g. "units/week = store count × avg".>
 - <Include edge cases, e.g. "Tenants without store data see blank fields that can still be edited".>
 - <Include fixed bugs as the new behaviour, e.g. "Revert now goes back to the last saved forecast, so it no longer drops to 0".>

How to test

 1. <Navigation: exact path through the app to the starting point, and the data needed (e.g. "a product that has sales in the selected period").>
 2. <Action, then the expected result, with concrete numbers (e.g. "2,000 ÷ 20 = 100").>
 3. ...
```

## Guidelines

1. **User language, not code.** Name screens, buttons, fields and labels as the
   user sees them ("Plan Stores", "Sales forecast", "Revert"). No function names,
   flags, file paths or API fields.
2. **Context bullets are behaviours.** One line each. Say what happens, not why it
   was built. Lead with the main feature, then the rules, then edge cases, then fixes.
3. **Every test step has an action and an expected result.** "Change X (20 → 25).
   Y should go up (2,000 → 2,500), Z stays at 100, and the badge shows +5."
4. **Use concrete values.** Show the numbers, before and after, and the arithmetic
   when a value is derived. Testers should be able to check the result at a glance.
5. **Steps build on each other.** Start from navigation, then the main path, then
   variations (other modes, other data), then edge cases (no data, cleared values),
   then persistence (apply, reopen), then the fixed bugs.
6. **Cover what the tests cover.** Derive steps from the ticket's acceptance criteria
   and the tests in the MR: each tested behaviour visible in the UI should have a step.
   Skip internals that QA can't observe.
7. **Name the data needed.** If a step needs specific data (a tenant without store
   data, a product with no sales, a future date range), say so in the step.
8. **For fixes, state the old symptom.** "It should go back to the saved value, not 0."
9. **Backend-only changes still get UI steps.** Translate the change into where it shows
   in the app (e.g. a rollup with a given time range and columns), with the before/after
   the tester should see.
10. **Use real values when you can.** If a local or dev environment is available,
    run the steps there and use the values you see as examples. Say which
    environment and date they come from, and that they move with the current week
    or data. Prefer "compare against <source of truth>" over exact numbers.
11. **Keep it short.** Aim for 5–8 context bullets and 5–15 steps. Split into two
    blurbs if the change covers unrelated areas.

## Example

```
@Steph

ENV: zero.dev.stylearcade.com

Ticket: https://app.clickup.com/t/6904933/SA-54518

Context:
The Product Forecasting settings drawer now has a Plan Stores button next to the forecasted sales units (units/week). It shows two fields: Ranged Store count and Avg Store units/wk.

 - The three values are linked: units/week = store count × avg. Editing one recalculates the others.
 - Badges show each field's change against history, independently (e.g. +5 stores, +10 avg).
 - Changing the sales period refreshes everything and resets the badges.
 - Works for both This product and Similar product.
 - Tenants without store data see blank fields that can still be edited.
 - Revert now goes back to the last saved forecast instead of history, so it no longer drops to 0 for periods with no sales.
 - Uplift % can go above 100%.

How to test

 1. Go to Products → Forecast. Hover over a product that has sales in the selected period, click the forecast button, and expand Sales forecast.
 2. Click Plan Stores. Check that avg = units/week ÷ store count (e.g. 2,000 ÷ 20 = 100).
 3. Change the store count (20 → 25). Units/week should go up (2,000 → 2,500), avg stays at 100, and the count badge shows +5.
 4. Change the avg (100 → 110). Units/week should become 2,750, the avg badge +10, and the count badge still +5. vs LY should update too, where LY data exists.
 5. Click the pencil on units/week and type a new value. Avg should update as you type. Click Cancel: everything should go back to how it was.
 6. Change the sales period (e.g. Last 12 wks). Units, store count and avg should update, and the badges disappear.
 7. Switch to Similar product and enter a product code. The fields should use the similar product's data, and steps 3–4 should behave the same.
 8. On a product or tenant with no store data, both fields should be blank. Type avg 15, then store count 12: units/week should become 180.
 9. Clear the store count. The fields go blank, and units/week keeps its value.
 10. Collapse the panel with «. The values should stay active.
 11. Click Apply, then reopen the drawer. The units/week and store count should be restored, and avg recalculated.
 12. Clear the store count, Apply and reopen. The saved count should be gone, and the historic count shows instead.
 13. Edit a saved forecast, then click Revert. It should go back to the saved value, not 0.
```

## Workflow

1. Gather the tester, env, ticket and the change (ask for anything missing, or leave placeholders).
2. Read the ticket, the diff and the tests to list the user-visible behaviours.
3. If an environment is available, run the steps and note real example values.
4. Draft the blurb with the template above and save it to `docs/qa-blurb/<slug>.md`.
5. Present it to the user for review and adjust.
