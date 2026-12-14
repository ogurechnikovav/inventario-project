// The page must address the interface files through a versioned path, and that path must only reach /static.
import test from 'node:test'
import assert from 'node:assert/strict'
import app from '../../src/index.js'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const seen = []
const ASSETS = { fetch: async req => { seen.push(`${new URL(req.url).pathname}|${req.headers.get('if-none-match') || ''}`); return new Response('file', { headers: { 'content-type': 'application/javascript' } }) } }
const get = (url, headers = {}, env = { ASSETS }) => app.request(url, { headers }, env)

test('the page addresses the interface files through a versioned path and is never cached itself', async () => {
  const r = await get('/')
  const html = await r.text()
  assert.match(html, /href="\/v\/[\w-]+\/app\.css"/)
  assert.match(html, /src="\/v\/[\w-]+\/app\.js"/)
  assert.ok(!html.includes('"/static/'))
  assert.equal(r.headers.get('cache-control'), 'no-cache')
})

test('versioned paths serve the current files from /static, whatever the version', async () => {
  let r = await get('/v/abc123/views/guias.js', { 'if-none-match': '"x"' })
  assert.equal(r.status, 200); assert.equal(await r.text(), 'file')
  r = await get('/v/another-version/app.css')
  assert.equal(r.status, 200)
  assert.deepEqual(seen, ['/static/views/guias.js|"x"', '/static/app.css|'])
})

test('nothing outside /static can be reached through a versioned path', async () => {
  const before = seen.length
  for (const u of ['/v/abc/../_worker.js', '/v/abc/%2e%2e/_worker.js', '/v/abc/a/../../x.js', '/v/abc/..%2f_worker.js', '/v/abc/..%5C_worker.js', '/v/abc/%E0%A4%A.js', '/v/abc/', '/v/abc']) assert.equal((await get(u)).status, 404, u)
  assert.equal(seen.length, before)
  assert.equal((await get('/v/abc/app.js', {}, {})).status, 404) // no assets binding
})

test('interface files refer to each other only by relative paths', () => {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/static')
  const files = fs.readdirSync(dir, { recursive: true }).filter(f => /\.(js|css)$/.test(f) && !f.startsWith('vendor'))
  assert.ok(files.length >= 11)
  for (const f of files) assert.ok(!/['"`(]\/static\//.test(fs.readFileSync(path.join(dir, f), 'utf8')), f)
})
