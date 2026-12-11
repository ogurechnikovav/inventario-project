// Runs the real Hono app against a throw-away local D1 (miniflare), no HTTP server needed.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPlatformProxy } from 'wrangler'
import app from '../../src/index.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

export async function setup() {
  const dir = path.join(root, '.test-state', `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`)
  const proxy = await getPlatformProxy({ configPath: path.join(root, 'wrangler.jsonc'), persist: { path: dir } })
  const db = proxy.env.DB
  for (const f of fs.readdirSync(path.join(root, 'migrations')).sort()) {
    const sql = fs.readFileSync(path.join(root, 'migrations', f), 'utf8').replace(/--.*$/gm, '')
    for (const st of sql.split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run()
  }
  const call = async (method, url, data) => {
    const res = await app.request(url, { method, headers: data === undefined ? {} : { 'content-type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data) }, { DB: db })
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch {}
    return { status: res.status, body: json, text }
  }
  const api = {
    db,
    get: url => call('GET', url), post: (url, d) => call('POST', url, d ?? {}), put: (url, d) => call('PUT', url, d ?? {}), del: (url, d) => call('DELETE', url, d ?? {}),
    async close() { await proxy.dispose(); fs.rmSync(dir, { recursive: true, force: true }) },
  }
  return api
}

export const today = () => new Date().toISOString().slice(0, 10)

// Synthetic pieces only: real inventory data is never used in tests or committed.
export const piece = (id, over = {}) => ({ pieza_id: id, serial: id, componente: `Pump ${id}`, estado: 'Disponible', ubicacion: 'Base', categoria: 'Equipo Fondo', tipo: 'Pump', unidad: 'Unidad', cantidad: 1, costo_unitario: 100, valor_registrado: 100, ...over })

export async function seed(api, items, catalogo = {}) {
  const r = await api.post('/api/import', { modo: 'agregar', archivo: 'seed', items, catalogo: { ubicacion: ['Base', 'Taller', 'POZO-1', 'POZO-2', 'Patio norte', 'Bodega 2'], ...catalogo }, clases: { 'Patio norte': 'POZO', 'Por confirmar': 'POZO', 'Bodega 2': 'nonsense' } })
  if (r.status !== 200) throw new Error('seed failed: ' + r.text)
  const all = (await api.get('/api/items')).body.items
  return Object.fromEntries(all.map(i => [i.pieza_id, i]))
}
export const byId = async api => Object.fromEntries((await api.get('/api/items')).body.items.map(i => [i.pieza_id, i]))
