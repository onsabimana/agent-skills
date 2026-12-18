# walkthrough.json

What the agent writes. `build.mjs build` resolves every pointer against git, fills in the counts and code, and refuses
to write a page when anything doesn't resolve.

```jsonc
{
  "mr": { "iid": 16441, "title": "…", "url": "…/-/merge_requests/16441", "base": "<base sha>", "head": "<head sha>" },
  // copy mr from `build.mjs facts <iid>`; base and head are the MR's diff_refs
  "artifact": { "slug": "…" }, // added after the first publish, so a re-run republishes the same page
  "summary": "What the MR does to the system, in 3 to 5 plain sentences: the lede at the top of the page.",
  "layers": [{ "id": "js", "name": "Coordinator (JS)" }], // top to bottom, in the order data flows
  "nodes": [
    {
      "id": "scroll",
      "label": "scrollPartitionWorker", // the module's name as people say it; shown in the box
      "layer": "worker",
      "paths": ["zig/api-hypercube/src/scroll.zig"], // a file, a folder, or a prefix ending in *
      "role": "What it does and what it hands on, in one or two sentences.",
    },
  ],
  "aside": [
    // changed files that aren't on the map, and why: the build fails on a changed file in neither
    { "id": "docs", "label": "Plan and benchmark docs", "paths": ["documentation/zig-hypercube"], "why": "…" },
  ],
  "edges": [
    {
      "id": "scroll-search",
      "from": "scroll",
      "to": "search", // the direction the data moves (a returned failure goes back up)
      "kind": "added", // added | changed | removed | unchanged, for the flow, not the files
      "label": "query → products found", // what moves, in a few words; shown on the arrow
      "detail": "One or two sentences on what moves and why.",
      "at": { "path": "zig/api-hypercube/src/scroll.zig", "anchor": "search_.search(arena", "lines": 12 },
    },
  ],
  "steps": [
    {
      "title": "Search, then summarize what was found",
      "nodes": ["scroll", "search", "summarizer"], // what the step lights; an edge's ends are added
      "edges": ["scroll-search"],
      "text": "Plain-English paragraphs, blank-line separated; `code` and **bold** only.",
      "show": [{ "path": "…", "anchor": "…", "lines": 12 }], // the code the step is about
      "questions": [
        { "q": "A question a reviewer should ask here", "a": "The answer, checked in the code", "at": [{ "path": "…", "anchor": "…" }] },
        { "q": "A question the code can't answer" }, // no a: an open question for the author or owner
      ],
    },
  ],
  "notes": [{ "text": "A reviewer's note from the interrogation", "at": [{ "path": "…", "anchor": "…" }] }],
}
```

## Pointers

A pointer is `{ path, anchor, lines? }`: a file and a piece of text on one line of it, copied from the file. The anchor
must be on a single line; the builder doesn't match across line breaks. `lines` is how much to show (30 by default).
What the page shows for it depends on the file:

| The file in the MR       | What's shown                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------- |
| modified, anchor in diff | the hunk around the anchor, + and − lines marked                                   |
| modified, anchor outside | the head version from the anchor, as context                                       |
| added                    | the head version from the anchor, every line marked +                              |
| deleted                  | the base version from the anchor, every line marked −                              |
| unchanged                | the head version from the anchor, as context (for flows the MR leaves as they are) |

The first line holding the anchor wins, so pick text that is unique in the file: a declaration (`pub fn putBatch(`), a
distinctive call, a comment phrase. The link on each excerpt opens GitLab at that line, at the MR's head commit (base
for a deleted file).

## Layout

The page lays the map out itself: one row per layer, its nodes spread across it in the order listed. So:

- at most 5 nodes in a layer, and 10 to 20 nodes in all;
- list a layer's nodes so the arrows between layers cross as little as they can: callers above what they call, and
  side by side in the order of their partners below;
- an arrow that skips a layer runs down a lane at the right edge, so keep those few.

The counts (files, + and −) and each node's status (added, modified, deleted, unchanged) come from git. Never write
them.

## Layers

Name layers after the system this MR moves through, top to bottom in the order a request or a record travels. For
Style Arcade, start from these and drop the ones the MR doesn't touch:

| Layer                   | Holds                                                           |
| ----------------------- | --------------------------------------------------------------- |
| Frontend                | snapshot machines and views, stores, the request the app sends  |
| API (JS)                | handlers, request schemas, the coordinator, routing             |
| Workers                 | hypercube workers (JS and Zig), their dispatch, MCP tools       |
| Instance data           | context, partitions, blob store, cache, S3 and DynamoDB clients |
| Search, summarize, sort | search, summarizer and statements, sorter, rollups              |
| Cubes and forecasting   | cube readers and writers, forecasting, sa-core libraries        |
| Ingest                  | ingest steps, mappings, what they write for the workers to read |
| Tenant config           | ingest.json5, app.json5, mappings                               |
| Proof and CI            | vectors, parity and e2e suites, coverage tools, CI jobs         |

The last layer is where tests, tools and CI go, so the reader can see what holds each flow.
