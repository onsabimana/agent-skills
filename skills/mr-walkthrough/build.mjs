#!/usr/bin/env node
// The walkthrough's facts come from git, never from the agent. The agent writes a walkthrough.json that names
// modules, flows and steps, and points at code by path and anchor text; this script resolves every pointer against
// the MR's base and head commits, pulls the real diff hunk or file excerpt for each, checks that every changed file
// is on the map or deliberately set aside, and fills the page template. A pointer that doesn't resolve is an error,
// so a page that builds shows only code that exists. The schema is in schema.md next to this file.
//
//   node build.mjs facts <iid>                        # MR metadata and its changed files, by directory
//   node build.mjs build <walkthrough.json> [--out <dir>]

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 30 })

// Pinned so a personal gitconfig can't change which hunks exist or how a rename shows up.
const DIFF = ['--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '--unified=3', '--src-prefix=a/', '--dst-prefix=b/']

function changedFiles(base, head) {
  const files = new Map()
  for (const line of git('diff', ...DIFF, '--name-status', base, head)
    .split('\n')
    .filter(Boolean)) {
    const [s, path] = line.split('\t')
    files.set(path, { path, status: { A: 'added', D: 'deleted' }[s[0]] ?? 'modified', added: 0, deleted: 0 })
  }
  for (const line of git('diff', ...DIFF, '--numstat', base, head)
    .split('\n')
    .filter(Boolean)) {
    const [a, d, path] = line.split('\t')
    const f = files.get(path)
    if (f) Object.assign(f, { added: a === '-' ? 0 : +a, deleted: d === '-' ? 0 : +d, binary: a === '-' })
  }
  return [...files.values()]
}

function facts(iid) {
  const mr = JSON.parse(execFileSync('glab', ['mr', 'view', String(iid), '-F', 'json'], { encoding: 'utf8' }))
  const { base_sha: base, head_sha: head } = mr.diff_refs
  for (const sha of [base, head]) {
    try {
      git('cat-file', '-e', `${sha}^{commit}`)
    } catch {
      git('fetch', 'origin', mr.source_branch, mr.target_branch)
    }
  }
  const files = changedFiles(base, head)
  const dirs = new Map()
  for (const f of files) {
    const dir = f.path.split('/').slice(0, 3).join('/')
    const d = dirs.get(dir) ?? { dir, files: 0, added: 0, deleted: 0, statuses: {} }
    d.files++
    d.added += f.added
    d.deleted += f.deleted
    d.statuses[f.status] = (d.statuses[f.status] ?? 0) + 1
    dirs.set(dir, d)
  }
  const commits = git('log', '--reverse', '--format=%h %s', `${base}..${head}`).split('\n').filter(Boolean)
  const out = {
    mr: { iid: mr.iid, title: mr.title, url: mr.web_url, base, head, source: mr.source_branch, target: mr.target_branch },
    totals: { files: files.length, added: files.reduce((n, f) => n + f.added, 0), deleted: files.reduce((n, f) => n + f.deleted, 0) },
    commits,
    dirs: [...dirs.values()].sort((a, b) => b.added + b.deleted - (a.added + a.deleted)),
  }
  process.stdout.write(JSON.stringify(out, null, 2) + '\n')
}

// ---- build ----

const errors = []
const warnings = []
const fail = msg => errors.push(msg)

const blobCache = new Map()
function blob(rev, path) {
  const key = `${rev}:${path}`
  if (!blobCache.has(key)) {
    try {
      blobCache.set(key, git('show', key).split('\n'))
    } catch {
      blobCache.set(key, null)
    }
  }
  return blobCache.get(key)
}

const diffCache = new Map()
function hunks(base, head, path) {
  if (!diffCache.has(path)) {
    const out = []
    let h = null
    for (const line of git('diff', ...DIFF, base, head, '--', path).split('\n')) {
      const m = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
      if (m) {
        h = { oldStart: +m[1], newStart: +m[2], lines: [] }
        out.push(h)
      } else if (h && /^[ +-]/.test(line)) h.lines.push(line)
    }
    diffCache.set(path, out)
  }
  return diffCache.get(path)
}

// A pointer is { path, anchor, lines? }. Its excerpt is the hunk around the anchor when the file was modified, or
// the lines from the anchor on when it was added, deleted or untouched. The line number it reports is in the head
// version (base for a deleted file), so a link opens on it.
function resolvePointer(ptr, ctx, where) {
  if (!ptr?.path || !ptr?.anchor) return fail(`${where}: a pointer needs path and anchor`)
  const file = ctx.changed.get(ptr.path)
  const status = file?.status ?? 'unchanged'
  const max = ptr.lines ?? 30
  if (status === 'modified') {
    for (const h of hunks(ctx.base, ctx.head, ptr.path)) {
      const i = h.lines.findIndex(l => l.slice(1).includes(ptr.anchor))
      if (i < 0) continue
      const from = Math.max(0, Math.min(i - 3, h.lines.length - max))
      const lines = h.lines.slice(from, from + max)
      let n = h.newStart
      for (const l of h.lines.slice(0, i)) if (l[0] !== '-') n++
      return { path: ptr.path, status, line: n, kind: 'diff', lines, cut: h.lines.length > lines.length }
    }
    const text = blob(ctx.head, ptr.path)
    const j = text?.findIndex(l => l.includes(ptr.anchor)) ?? -1
    if (j < 0) return fail(`${where}: "${ptr.anchor}" is in neither the diff nor the head version of ${ptr.path}`)
    // In the file but outside the changed hunks: show it as context.
    return { path: ptr.path, status, line: j + 1, kind: 'code', lines: text.slice(j, j + max).map(l => ' ' + l) }
  }
  const rev = status === 'deleted' ? ctx.base : ctx.head
  const text = blob(rev, ptr.path)
  if (!text) return fail(`${where}: ${ptr.path} doesn't exist at ${rev.slice(0, 10)}`)
  const j = text.findIndex(l => l.includes(ptr.anchor))
  if (j < 0) return fail(`${where}: "${ptr.anchor}" isn't in ${ptr.path}`)
  const mark = { added: '+', deleted: '-' }[status] ?? ' '
  const lines = text.slice(j, j + max).map(l => mark + l)
  return { path: ptr.path, status, line: j + 1, kind: status === 'unchanged' ? 'code' : 'diff', lines, cut: text.length > j + max }
}

function build(file, outDir) {
  const w = JSON.parse(readFileSync(file, 'utf8'))
  const { base, head } = w.mr ?? {}
  if (!base || !head) throw new Error('walkthrough.json needs mr.base and mr.head (copy them from `facts`)')
  const files = changedFiles(base, head)
  const ctx = { base, head, changed: new Map(files.map(f => [f.path, f])) }
  const headTree = new Set(git('ls-tree', '-r', '--name-only', head).split('\n'))
  const baseTree = new Set(git('ls-tree', '-r', '--name-only', base).split('\n'))
  const exists = p => [...headTree, ...baseTree].some(f => covers(p, f))

  const unique = (list, what) => {
    const seen = new Set()
    for (const x of list ?? []) {
      if (!x.id) fail(`${what}: an entry has no id`)
      else if (seen.has(x.id)) fail(`${what}: duplicate id ${x.id}`)
      seen.add(x.id)
    }
    return seen
  }
  const layerIds = unique(w.layers, 'layers')
  const nodeIds = unique(w.nodes, 'nodes')
  const edgeIds = unique(w.edges, 'edges')

  // Every changed file goes to the node or aside group with the longest matching path; none may be left over.
  const owners = [
    ...(w.nodes ?? []).flatMap(n => (n.paths ?? []).map(p => ({ p, owner: n }))),
    ...(w.aside ?? []).flatMap(a => (a.paths ?? []).map(p => ({ p, owner: a }))),
  ]
  for (const { p, owner } of owners) if (!exists(p)) fail(`${owner.id ?? owner.label}: path ${p} is in neither commit`)
  for (const o of [...(w.nodes ?? []), ...(w.aside ?? [])]) Object.assign(o, { files: [], added: 0, deleted: 0 })
  const left = []
  for (const f of files) {
    const match = owners.filter(({ p }) => covers(p, f.path)).sort((a, b) => b.p.length - a.p.length)[0]
    if (!match) {
      left.push(f.path)
      continue
    }
    match.owner.files.push(f)
    match.owner.added += f.added
    match.owner.deleted += f.deleted
  }
  if (left.length) fail(`${left.length} changed files are neither on the map nor set aside:\n  ${left.join('\n  ')}`)

  for (const n of w.nodes ?? []) {
    if (!layerIds.has(n.layer)) fail(`node ${n.id}: unknown layer ${n.layer}`)
    if (!n.paths?.length) fail(`node ${n.id}: no paths`)
    const st = new Set(n.files.map(f => f.status))
    n.status = !n.files.length ? 'unchanged' : st.size === 1 && !st.has('modified') ? [...st][0] : 'modified'
    if (n.kind === 'removed' && n.status !== 'deleted') warnings.push(`node ${n.id}: marked removed but its files aren't all deleted`)
  }
  for (const [i, l] of (w.layers ?? []).entries()) {
    const count = (w.nodes ?? []).filter(n => n.layer === l.id).length
    if (count > 5) fail(`layer ${l.id}: ${count} nodes, at most 5 fit a row; merge some or split the layer`)
    l.index = i
  }
  for (const e of w.edges ?? []) {
    if (!nodeIds.has(e.from)) fail(`edge ${e.id}: unknown from ${e.from}`)
    if (!nodeIds.has(e.to)) fail(`edge ${e.id}: unknown to ${e.to}`)
    if (!['added', 'removed', 'changed', 'unchanged'].includes(e.kind))
      fail(`edge ${e.id}: kind must be added, removed, changed or unchanged`)
    if (!e.label) fail(`edge ${e.id}: no label (say what moves along it)`)
    if (!e.at) fail(`edge ${e.id}: no "at" pointer to where the flow happens in code`)
    else e.at = resolvePointer(e.at, ctx, `edge ${e.id}`)
  }
  for (const [i, s] of (w.steps ?? []).entries()) {
    const where = `step ${i + 1} (${s.title ?? 'untitled'})`
    s.nodes ??= []
    s.edges ??= []
    for (const id of s.nodes) if (!nodeIds.has(id)) fail(`${where}: unknown node ${id}`)
    for (const id of s.edges ?? []) {
      if (!edgeIds.has(id)) fail(`${where}: unknown edge ${id}`)
      const e = w.edges.find(x => x.id === id)
      if (e && !(s.nodes ?? []).includes(e.from)) s.nodes.push(e.from)
      if (e && !(s.nodes ?? []).includes(e.to)) s.nodes.push(e.to)
    }
    if (!s.text) fail(`${where}: no text`)
    s.show = (s.show ?? []).map((p, k) => resolvePointer(p, ctx, `${where} show[${k}]`))
    for (const [k, q] of (s.questions ?? []).entries()) {
      if (!q.q) fail(`${where} question ${k + 1}: no q`)
      q.at = (q.at ?? []).map((p, m) => resolvePointer(p, ctx, `${where} question ${k + 1} at[${m}]`))
    }
  }
  if (!w.steps?.length) fail('no steps')
  for (const [k, n] of (w.notes ?? []).entries()) n.at = (n.at ?? []).map((p, m) => resolvePointer(p, ctx, `note ${k + 1} at[${m}]`))

  for (const m of warnings) console.warn(`warning: ${m}`)
  if (errors.length) {
    for (const m of errors) console.error(`error: ${m}`)
    console.error(`\n${errors.length} errors; nothing written`)
    process.exit(1)
  }

  w.totals = { files: files.length, added: files.reduce((n, f) => n + f.added, 0), deleted: files.reduce((n, f) => n + f.deleted, 0) }
  w.mr.project = w.mr.url.split('/-/merge_requests')[0]
  w.built = { at: new Date().toISOString() }
  const json = JSON.stringify(w)
    .replace(/</g, '\\u003c')
    .replace(/[\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16))
  const html = readFileSync(join(HERE, 'template.html'), 'utf8')
    .replace('<!--TITLE-->', () => escapeHtml(`!${w.mr.iid} walkthrough`))
    // (a function, so $ in the data isn't read as a replacement pattern; \s* as prettier puts a space there)
    .replace(/\/\*WALKTHROUGH_DATA\*\/\s*null/, () => json)
  const out = resolve(outDir ?? dirname(file))
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'index.html'), html)
  const shown = (w.nodes ?? []).reduce((n, x) => n + x.files.length, 0)
  console.log(
    `${join(out, 'index.html')}: ${w.nodes.length} modules, ${w.edges.length} flows, ${w.steps.length} steps; ${shown} of ${files.length} changed files on the map, ${files.length - shown} set aside`,
  )
}

// A path covers a file when it is the file, a folder holding it, or ends in * and is the start of the file's path.
const covers = (p, file) => (p.endsWith('*') ? file.startsWith(p.slice(0, -1)) : file === p || file.startsWith(p.replace(/\/$/, '') + '/'))

const escapeHtml = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const [cmd, arg, ...rest] = process.argv.slice(2)
if (cmd === 'facts' && arg) facts(arg.replace(/^!/, ''))
else if (cmd === 'build' && arg)
  build(arg, rest[rest.indexOf('--out') + 1] && rest.includes('--out') ? rest[rest.indexOf('--out') + 1] : undefined)
else {
  console.error('usage: build.mjs facts <iid> | build <walkthrough.json> [--out <dir>]')
  process.exit(2)
}
