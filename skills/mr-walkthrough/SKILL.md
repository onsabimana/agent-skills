---
name: mr-walkthrough
description: |
  Start an interrogation of a GitLab merge request: a map of the modules it touches and the data flowing between them
  (new, changed and removed flows marked), steps that follow the data, each with the real diff and the questions a
  reviewer should ask there, published as a private artifact. Then go through it with the reader, step by step, answering
  from the code. Every line of code on the page comes from git and every pointer is checked, so it shows only what exists.
  Use when someone wants to understand, interrogate, walk through or get a map of an MR (theirs or someone else's)
  before reviewing it, handing it over or deciding on it. Not a review: findings go to /sa-review.
argument-hint: '[!<iid>|<MR url>]'
---

# /mr-walkthrough

Arguments: `$ARGUMENTS`: an MR (`!<iid>` or its URL). Without one, the current branch's MR; if the branch has none, ask
which.

The page answers "what does this MR do to the system, and where do I start asking?" It is not a review: it gives no
verdict and finds no bugs. Something that looks wrong goes on a list for `/sa-review` (step 6).

You write data, never HTML. `walkthrough.json` names modules, flows and steps, and points at code by path and anchor
text. `build.mjs` resolves every pointer against the MR's base and head commits, pulls in the real hunks, counts the
lines, and fills `template.html`. A pointer that doesn't resolve, or a changed file that is neither on the map nor set
aside, fails the build. The schema is `schema.md`, next to this file; read it before writing the JSON.

Files named here (`build.mjs`, `template.html`, `schema.md`) live in this skill's base directory, shown when the skill
loads. Use that path, not one relative to the checkout. The working folder is `docs/walkthroughs/<iid>/`, which git
ignores: it keeps the JSON for re-runs, and nothing is committed.

## 1. Facts

```bash
mkdir -p docs/walkthroughs/<iid>
node <skill dir>/build.mjs facts <iid> > docs/walkthroughs/<iid>/facts.json
```

That gives the MR's title, URL, base and head, its commits, and its changed files grouped by directory, with line
counts. It fetches the MR's branches if the commits are missing. The MR doesn't need to be checked out. Read the MR
description and the linked ticket too (`glab mr view <iid>`), and any plan or handover doc the description names.

## 2. Follow the data

Read the code in the order the data moves, not in diff order. Find where a request or record enters the change, and
follow it through each module to where it leaves (an answer, a write, a log). Read the JS or other code the change
calls or replaces, as well as the diff: an unchanged flow the MR now depends on belongs on the map. Note, as you go,
the exact text of the lines you'll point at.

For an MR of more than about 80 files, send a background Explore agent per area (as `facts.json` groups them) to
report: what comes in, what it does, what goes out, which modules it calls, and the `path` and anchor text of each.
Read the entry point and the main path yourself: the walkthrough's account is yours.

While reading, write down what a reviewer would want to ask at each point: what an input is assumed to be, what
happens on an empty, failed or partial input, who else reads or writes the same data, what isn't retried or rolled
back, and where behaviour reaches past the MR's stated scope. Answer each from the code and keep the pointer. Keep the
questions the code can't answer (owner decisions, rollout, production data) as open ones.

## 3. Write walkthrough.json

Follow `schema.md`. The words:

- **Plain English.** Write for someone who knows the product but hasn't seen this code. Explain what each module takes
  in, what it does to it, and what it hands on. A file or function name is a pointer, in backticks, never the
  substance of a sentence.
- **The summary** opens the page: what the MR does to the system in 3 to 5 sentences, including how it is switched on
  and how it is proved.
- **Steps follow the data**, 4 to 8 of them, each lighting the 2 to 6 modules it's about. The last step is how the change is
  held correct (tests, vectors, tools, CI).
- **Each step** gets 2 or 3 excerpts (`show`) of the code it describes, and 2 to 4 questions. At most one or two are
  open ones; the rest are answered, each answer with its pointers. Lead with the question that most changes what a
  reviewer thinks of the step: a fallback that isn't there, a write in a mode that looks read-only, a change that
  reaches tenants who didn't opt in.
- **Edges are flows**, labelled with what moves ("query → products found", "refusal: E_NO_RETRY"), and marked added,
  changed, removed or unchanged for the flow itself. Every edge points at the line where the flow happens.
- **Claims are checked.** Every answer is something you read in the code, not something the MR description or a
  comment asserts. Where only a comment says so, the answer says "per the port's notes".

## 4. Build

```bash
node <skill dir>/build.mjs build docs/walkthroughs/<iid>/walkthrough.json
```

Fix every error and build again; there's no partial page. Errors that say a changed file is on neither the map nor
aside usually mean a module's `paths` miss a file, or the MR deleted something the map doesn't show: put it where it
belongs rather than setting it aside, unless it truly carries no behaviour (docs, version bumps, other packages'
boilerplate).

## 5. Publish

Publish `docs/walkthroughs/<iid>/index.html` with the claude-artifacts server's publish-from-files tool, private, with
the title `!<iid> walkthrough` and the icon `map`. Record the slug in the JSON as `artifact.slug`. On a re-run,
republish to that slug (base version from `get_artifact`) instead of making a new page.

Without the claude-artifacts server, the page is still whole on its own (one file, no server): open it with `open docs/walkthroughs/<iid>/index.html` and give the reader its path. Its code links go to GitLab.

## 6. Interrogate

The page is the map; the interrogation happens in the session. Show the reader:

1. the link, and the summary;
2. the steps as a numbered list, one line each, marking the questions you think matter most;
3. one frame-check: "Does this match your understanding of what this MR does?"

If they correct the framing, fix the JSON, rebuild and republish before going on. Then follow their lead: a step
number, a question from the page, or their own. Answer from the code, with `path:line` links, reading the code again
rather than relying on what you read in step 2. When an answer changes something on the page (a wrong claim, a better
question, a flow you missed), fix the JSON.

Keep two lists as you go, in the reader's words:

- **Notes**: what they concluded or want to remember. These go in the JSON's `notes`, with pointers, and on the page.
- **For /sa-review**: anything that looks like a bug or a design issue. Don't fix it here, and don't post it.

When they're done, rebuild and republish with the notes, then give them the link and the /sa-review list.

## Writes nothing outward

The page is private until its owner shares it. Nothing goes to GitLab, ClickUp or Slack. If the reader wants the link
in the MR description or a thread, ask first, and post only the link.
