#!/usr/bin/env node
// Decode / encode the `req=` parameter of a Style Arcade report URL (rollups, products).
// `req` is base64url(gzip(JSON)). Read-only helper for QA: it never touches the repo.
//
//   node report-url.mjs decode '<url>'            -> prints the request JSON
//   node report-url.mjs encode '<url>' req.json   -> prints <url> with req replaced by req.json
//   node report-url.mjs rehost '<url>' <host>     -> same URL on another host (e.g. test5.dev.stylearcade.com)
import { gunzipSync, gzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'

const [cmd, rawUrl, arg] = process.argv.slice(2)
if (!cmd || !rawUrl) {
  console.error('usage: report-url.mjs decode|encode|rehost <url> [req.json|host]')
  process.exit(1)
}

const url = new URL(rawUrl.replace(/&amp;/g, '&'))

const decode = value => JSON.parse(gunzipSync(Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64')).toString())
const encode = obj =>
  gzipSync(Buffer.from(JSON.stringify(obj))).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

if (cmd === 'decode') {
  const req = url.searchParams.get('req')
  if (!req) throw new Error('URL has no req= parameter')
  console.log(JSON.stringify(decode(req), null, 2))
} else if (cmd === 'encode') {
  if (!arg) throw new Error('encode needs a req.json path')
  url.searchParams.set('req', encode(JSON.parse(readFileSync(arg, 'utf8'))))
  console.log(url.toString())
} else if (cmd === 'rehost') {
  if (!arg) throw new Error('rehost needs a host')
  url.host = arg
  console.log(url.toString())
} else {
  throw new Error(`unknown command ${cmd}`)
}
