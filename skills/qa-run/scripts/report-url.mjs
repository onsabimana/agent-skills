#!/usr/bin/env node
// Decode / encode the `req=` parameter of a Style Arcade report URL (rollups, products).
// `req` is base64url(gzip(JSON)). Read-only helper for QA: it never touches the repo.
//
//   node report-url.mjs decode '<url>'            -> prints the request JSON
//   node report-url.mjs encode '<url>' req.json   -> prints <url> with req replaced by req.json
//   node report-url.mjs rehost '<url>' <env>      -> same URL on another env: short name (j, fox, test5),
//                                                    full host, or localhost:3000
//   node report-url.mjs tenant '<url>' <tenant>   -> same URL for another tenant (first path segment)
import { gunzipSync, gzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'

const [cmd, rawUrl, arg] = process.argv.slice(2)
if (!cmd || !rawUrl) {
  console.error('usage: report-url.mjs decode|encode|rehost|tenant <url> [req.json|env|tenant]')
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
  if (!arg) throw new Error('rehost needs an env')
  if (/^localhost(:\d+)?$/.test(arg)) {
    url.protocol = 'http:'
    url.host = arg.includes(':') ? arg : `${arg}:3000`
  } else {
    url.protocol = 'https:'
    url.host = arg.includes('.') ? arg : `${arg}.dev.stylearcade.com`
  }
  console.log(url.toString())
} else if (cmd === 'tenant') {
  if (!arg) throw new Error('tenant needs a tenant id')
  const parts = url.pathname.split('/')
  parts[1] = arg
  url.pathname = parts.join('/')
  console.log(url.toString())
} else {
  throw new Error(`unknown command ${cmd}`)
}
