// Small helpers around D1. Every mutation is ONE db.batch(): D1 runs a batch as a transaction,
// so a failed guard (see below) rolls back everything that came before it.

export class ApiError extends Error {
  constructor(status, code, detail) { super(code); this.status = status; this.code = code; this.detail = detail }
}

export const nowIso = () => new Date().toISOString()

/** Precondition checked inside the transaction: if `cond` is false the batch aborts. */
export function guard(db, cond, ...binds) {
  return db.prepare(`INSERT INTO _assert(ok) SELECT CASE WHEN (${cond}) THEN 1 END`).bind(...binds)
}

export async function runBatch(db, stmts) {
  try {
    return await db.batch([...stmts, db.prepare('DELETE FROM _assert')])
  } catch (e) {
    const msg = String(e && e.message)
    if (msg.includes('_assert.ok')) throw new ApiError(409, 'conflicto')
    if (msg.includes('items.pieza_key')) throw new ApiError(409, 'pieza_duplicada')
    if (msg.includes('guias.numero')) throw new ApiError(409, 'numero_duplicado')
    if (msg.includes('catalogo.lista')) throw new ApiError(409, 'catalogo_duplicado')
    throw e
  }
}

export function chunk(arr, n) {
  const out = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}

const MOV_FIELDS = ['ts', 'fecha', 'pieza_id', 'componente', 'tipo', 'estado_ant', 'estado_nuevo', 'ubic_ant', 'ubic_nueva', 'cant_ant', 'cant_nueva', 'unidad', 'guia_numero', 'usuario', 'nota',
  'costo_unitario', 'categoria', 'tipo_pieza']

/** What the log remembers about the piece itself (as it is after the operation): the analytics value movements with it. */
export const movSnap = it => ({ costo_unitario: it.costo_unitario ?? null, categoria: it.categoria ?? null, tipo_pieza: it.tipo ?? null })

/** Log rows. A row carries either item_id or pieza_key (for pieces created earlier in the same batch). */
export function movStatements(db, rows) {
  return chunk(rows, 200).map(part => db.prepare(
    `INSERT INTO movements (item_id, ${MOV_FIELDS.join(', ')})
     SELECT COALESCE(json_extract(value,'$.item_id'), (SELECT id FROM items WHERE pieza_key = json_extract(value,'$.pieza_key'))),
            ${MOV_FIELDS.map(f => `json_extract(value,'$.${f}')`).join(', ')}
     FROM json_each(?)`).bind(JSON.stringify(part)))
}

export async function loadCatalogo(db) {
  const { results } = await db.prepare('SELECT id, lista, valor, clase FROM catalogo ORDER BY lista, orden, valor COLLATE NOCASE').all()
  const cat = { ubicacion: [], categoria: [], tipo: [] }
  for (const r of results) cat[r.lista].push(r)
  return cat
}

export const claseMap = cat => new Map(cat.ubicacion.map(u => [u.valor, u.clase]))

export async function loadSettings(db) {
  const { results } = await db.prepare('SELECT clave, valor FROM settings').all()
  return Object.fromEntries(results.map(r => [r.clave, r.valor ?? '']))
}

export const ITEM_COLS = 'id, pieza_id, serial, componente, posicion_sello, estado, ubicacion, categoria, tipo, unidad, cantidad, costo_unitario, valor_registrado, fecha_ult_mov, guia_ult, observaciones, fila_original, guia_abierta_id, rev, updated_at'

export async function itemsByIds(db, ids, cols = ITEM_COLS) {
  const out = new Map()
  for (const part of chunk(ids, 500)) {
    const { results } = await db.prepare(`SELECT ${cols} FROM items WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(part)).all()
    for (const r of results) out.set(r.id, r)
  }
  return out
}
