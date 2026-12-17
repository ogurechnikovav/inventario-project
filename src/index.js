import { Hono } from 'hono'
import * as R from '../public/static/shared/rules.js'
import { ApiError, nowIso, guard, runBatch, chunk, movStatements, movSnap, loadCatalogo, claseMap, loadSettings, ITEM_COLS, itemsByIds } from './db.js'
import { body, usr, intParam, checkFecha, guardItems } from './http.js'
import { guias } from './guias.js'
import { PAGE } from './page.js'

const app = new Hono()

app.onError((e, c) => {
  if (e instanceof ApiError) return c.json({ error: e.code, detail: e.detail ?? null }, e.status)
  console.error(e)
  return c.json({ error: 'error_interno' }, 500)
})
app.notFound(c => c.json({ error: 'no_encontrado' }, 404))

const ITEM_SELECT = `SELECT ${ITEM_COLS.split(', ').map(c => 'i.' + c).join(', ')}, g.numero AS guia_abierta_num, g.destino AS guia_abierta_dest
  FROM items i LEFT JOIN guias g ON g.id = i.guia_abierta_id`

app.get('/', c => { c.header('Cache-Control', 'no-cache'); return c.html(PAGE) })

// Interface files under a versioned address (see page.js). The version only makes the address unique;
// the files always come from /static of the current build.
app.get('/v/:ver/*', c => {
  const rest = c.req.path.split('/').slice(3).join('/')
  let plain
  try { plain = decodeURIComponent(rest) } catch { return c.notFound() }
  if (!c.env.ASSETS || !rest || plain.split(/[\\/]/).includes('..')) return c.notFound()
  const url = new URL('/static/' + rest, c.req.url)
  if (!url.pathname.startsWith('/static/')) return c.notFound()
  return c.env.ASSETS.fetch(new Request(url, { headers: c.req.raw.headers }))
})

app.get('/api/meta', async c => {
  const db = c.env.DB
  const [catalogo, settings] = await Promise.all([loadCatalogo(db), loadSettings(db)])
  return c.json({ catalogo, settings })
})

app.get('/api/items', async c => {
  const { results } = await c.env.DB.prepare(`${ITEM_SELECT} ORDER BY i.id`).all()
  return c.json({ items: results })
})

function checkCatalogo(v, cat, errors) {
  for (const f of ['ubicacion', 'categoria', 'tipo']) {
    if (v[f] && !errors.some(e => e.field === f) && !cat[f].some(x => x.valor === v[f])) errors.push({ field: f, code: 'no_en_catalogo' })
  }
}

const INSERT_COLS = ['pieza_id', 'pieza_key', 'serial', 'componente', 'posicion_sello', 'estado', 'ubicacion', 'categoria', 'tipo', 'unidad', 'cantidad', 'costo_unitario', 'valor_registrado', 'fecha_ult_mov', 'guia_ult', 'observaciones', 'fila_original', 'extra']
function insertItemsStatements(db, rows, ts) {
  return chunk(rows, 100).map(part => db.prepare(
    `INSERT INTO items (${INSERT_COLS.join(', ')}, created_at, updated_at)
     SELECT ${INSERT_COLS.map(f => `json_extract(value,'$.${f}')`).join(', ')}, ?, ? FROM json_each(?)`).bind(ts, ts, JSON.stringify(part)))
}

// ---- manual entry of a piece
app.post('/api/items', async c => {
  const db = c.env.DB, b = await body(c)
  const { value: v, errors } = R.validateItem({ ...(b.item || {}), fecha_ult_mov: b.fecha })
  const cat = await loadCatalogo(db)
  checkCatalogo(v, cat, errors)
  if (!b.fecha) errors.push({ field: 'fecha', code: 'requerido' })
  else if (v.fecha_ult_mov) checkFecha(v.fecha_ult_mov, 'fecha', errors)
  if (v.estado === R.ESTADO_TRANSITO) errors.push({ field: 'estado', code: 'transito_solo_por_guia' })
  else if (!errors.some(e => e.field === 'estado' || e.field === 'ubicacion')) {
    const code = R.checkEstadoUbic(v.estado, claseMap(cat).get(v.ubicacion))
    if (code) errors.push({ field: 'estado', code })
  }
  if (errors.length) throw new ApiError(422, 'validacion', errors)
  if (await db.prepare('SELECT 1 FROM items WHERE pieza_key = ?').bind(v.pieza_key).first()) throw new ApiError(409, 'pieza_duplicada')
  const ts = nowIso()
  await runBatch(db, [
    ...insertItemsStatements(db, [{ ...v, fila_original: null, extra: null }], ts),
    ...movStatements(db, [{ pieza_key: v.pieza_key, ts, fecha: v.fecha_ult_mov, pieza_id: v.pieza_id, componente: v.componente, tipo: 'ALTA',
      estado_nuevo: v.estado, ubic_nueva: v.ubicacion, cant_nueva: v.cantidad, unidad: v.unidad, guia_numero: v.guia_ult, usuario: usr(b), nota: R.cleanText(b.nota).slice(0, 500) || null, ...movSnap(v) }]),
  ])
  return c.json({ item: await db.prepare(`${ITEM_SELECT} WHERE i.pieza_key = ?`).bind(v.pieza_key).first() }, 201)
})

// ---- edit the card of a piece (state and place change only through a movement or a guide)
const EDITABLE = ['pieza_id', 'serial', 'componente', 'posicion_sello', 'categoria', 'tipo', 'unidad', 'cantidad', 'costo_unitario', 'valor_registrado', 'observaciones']
app.put('/api/items/:id', async c => {
  const db = c.env.DB, b = await body(c), id = intParam(c)
  const cur = (await itemsByIds(db, [id])).get(id)
  if (!cur) throw new ApiError(404, 'no_encontrado')
  if (cur.rev !== b.rev) throw new ApiError(409, 'conflicto')
  if (cur.guia_abierta_id) throw new ApiError(409, 'pieza_en_transito')
  const raw = { ...cur }
  for (const f of EDITABLE) if (b.item && f in b.item) raw[f] = b.item[f]
  const { value: v, errors } = R.validateItem(raw)
  const changed = EDITABLE.filter(f => (v[f] ?? null) !== (cur[f] ?? null))
  if (changed.includes('categoria') || changed.includes('tipo')) {
    const cat = await loadCatalogo(db)
    for (const f of ['categoria', 'tipo']) if (changed.includes(f) && v[f] && !cat[f].some(x => x.valor === v[f])) errors.push({ field: f, code: 'no_en_catalogo' })
  }
  if (errors.length) throw new ApiError(422, 'validacion', errors)
  if (!changed.length) return c.json({ item: await db.prepare(`${ITEM_SELECT} WHERE i.id = ?`).bind(id).first(), sin_cambios: true })
  const ts = nowIso()
  const nota = changed.map(f => `${f}: ${cur[f] ?? '—'} → ${v[f] ?? '—'}`).join('; ')
  const motivo = R.cleanText(b.nota).slice(0, 300)
  await runBatch(db, [
    guard(db, 'EXISTS (SELECT 1 FROM items WHERE id = ? AND rev = ? AND guia_abierta_id IS NULL)', id, cur.rev),
    db.prepare(`UPDATE items SET ${changed.map(f => `${f} = ?`).join(', ')}${changed.includes('pieza_id') ? ', pieza_key = ?' : ''}, rev = rev + 1, updated_at = ? WHERE id = ?`)
      .bind(...changed.map(f => v[f] ?? null), ...(changed.includes('pieza_id') ? [v.pieza_key] : []), ts, id),
    ...movStatements(db, [{ item_id: id, ts, fecha: ts.slice(0, 10), pieza_id: v.pieza_id, componente: v.componente, tipo: 'EDICION',
      estado_ant: cur.estado, estado_nuevo: cur.estado, ubic_ant: cur.ubicacion, ubic_nueva: cur.ubicacion,
      cant_ant: cur.cantidad, cant_nueva: v.cantidad, unidad: v.unidad, usuario: usr(b), nota: ((motivo ? motivo + ' | ' : '') + nota).slice(0, 1000), ...movSnap(v) }]),
  ])
  return c.json({ item: await db.prepare(`${ITEM_SELECT} WHERE i.id = ?`).bind(id).first() })
})

app.delete('/api/items/:id', async c => {
  const db = c.env.DB, b = await body(c), id = intParam(c)
  const cur = (await itemsByIds(db, [id])).get(id)
  if (!cur) throw new ApiError(404, 'no_encontrado')
  if (cur.rev !== b.rev) throw new ApiError(409, 'conflicto')
  if (cur.guia_abierta_id) throw new ApiError(409, 'pieza_en_transito')
  const motivo = R.cleanText(b.motivo).slice(0, 500)
  if (!motivo) throw new ApiError(422, 'validacion', [{ field: 'motivo', code: 'requerido' }])
  const enBorrador = `EXISTS (SELECT 1 FROM guia_lines l JOIN guias g ON g.id = l.guia_id WHERE l.item_id = ? AND g.status = 'BORRADOR')`
  if (await db.prepare(`SELECT 1 WHERE ${enBorrador}`).bind(id).first()) throw new ApiError(409, 'pieza_en_borrador')
  const ts = nowIso()
  await runBatch(db, [
    guard(db, `EXISTS (SELECT 1 FROM items WHERE id = ? AND rev = ? AND guia_abierta_id IS NULL) AND NOT ${enBorrador}`, id, cur.rev, id),
    db.prepare('DELETE FROM items WHERE id = ?').bind(id),
    ...movStatements(db, [{ item_id: id, ts, fecha: ts.slice(0, 10), pieza_id: cur.pieza_id, componente: cur.componente, tipo: 'BAJA',
      estado_ant: cur.estado, ubic_ant: cur.ubicacion, cant_ant: cur.cantidad, unidad: cur.unidad, usuario: usr(b), nota: motivo, ...movSnap(cur) }]),
  ])
  return c.json({ ok: true })
})

// ---- manual movement of one or many pieces
app.post('/api/items/move', async c => {
  const db = c.env.DB, b = await body(c)
  const list = Array.isArray(b.items) ? b.items : []
  if (!list.length) throw new ApiError(400, 'sin_piezas')
  if (list.length > 5000) throw new ApiError(400, 'demasiadas_piezas')
  const estado = R.cleanText(b.estado) || null, ubic = R.cleanText(b.ubicacion) || null
  const errors = []
  if (!estado && !ubic) throw new ApiError(400, 'sin_cambios')
  if (estado && !R.ESTADOS.includes(estado)) errors.push({ field: 'estado', code: 'valor_no_permitido' })
  if (estado === R.ESTADO_TRANSITO) errors.push({ field: 'estado', code: 'transito_solo_por_guia' })
  checkFecha(b.fecha, 'fecha', errors)
  const clases = claseMap(await loadCatalogo(db))
  if (ubic && !clases.has(ubic)) errors.push({ field: 'ubicacion', code: 'no_en_catalogo' })
  const guiaRef = R.cleanText(b.guia_ref).slice(0, 40) || null
  const nota = R.cleanText(b.nota).slice(0, 500) || null
  if (errors.length) throw new ApiError(422, 'validacion', errors)

  const seen = new Set()
  for (const x of list) {
    if (!x || !Number.isInteger(x.id) || !Number.isInteger(x.rev) || seen.has(x.id)) throw new ApiError(400, 'json_invalido')
    seen.add(x.id)
  }
  const cur = await itemsByIds(db, [...seen])
  const problems = [], changes = [], logs = []
  const ts = nowIso()
  let omitidas = 0
  for (const x of list) {
    const it = cur.get(x.id)
    if (!it) { problems.push({ id: x.id, code: 'no_existe' }); continue }
    const p = code => problems.push({ id: it.id, pieza: it.pieza_id, code })
    if (it.rev !== x.rev) { p('modificada'); continue }
    if (it.guia_abierta_id) { p('pieza_en_transito'); continue }
    const ne = estado || it.estado, nu = ubic || it.ubicacion
    if (ne === it.estado && nu === it.ubicacion) { omitidas++; continue }
    if (ne === R.ESTADO_TRANSITO) { p('transito_solo_por_guia'); continue }
    const code = R.checkEstadoUbic(ne, clases.get(nu) ?? R.guessClase(nu))
    if (code) { p(code); continue }
    changes.push({ id: it.id, rev: it.rev, estado: ne, ubicacion: nu })
    logs.push({ item_id: it.id, ts, fecha: b.fecha, pieza_id: it.pieza_id, componente: it.componente, tipo: 'MOVIMIENTO',
      estado_ant: it.estado, estado_nuevo: ne, ubic_ant: it.ubicacion, ubic_nueva: nu, cant_ant: it.cantidad, cant_nueva: it.cantidad,
      unidad: it.unidad, guia_numero: guiaRef, usuario: usr(b), nota, ...movSnap(it) })
  }
  if (problems.length) throw new ApiError(422, 'piezas_con_problemas', problems)
  if (!changes.length) throw new ApiError(400, 'sin_cambios')
  await runBatch(db, [
    ...guardItems(db, changes),
    ...chunk(changes, 500).map(part => db.prepare(
      `UPDATE items SET estado = json_extract(j.value,'$.estado'), ubicacion = json_extract(j.value,'$.ubicacion'),
              fecha_ult_mov = ?, guia_ult = ?, rev = items.rev + 1, updated_at = ?
       FROM json_each(?) j WHERE items.id = json_extract(j.value,'$.id')`).bind(b.fecha, guiaRef, ts, JSON.stringify(part))),
    ...movStatements(db, logs),
  ])
  return c.json({ movidas: changes.length, omitidas })
})

// ---- movement log
app.get('/api/movements', async c => {
  const db = c.env.DB, q = c.req.query()
  const where = [], binds = []
  if (q.item_id) { where.push('item_id = ?'); binds.push(Number(q.item_id) || 0) }
  if (q.tipo) { where.push('tipo = ?'); binds.push(q.tipo) }
  if (q.desde) { where.push('fecha >= ?'); binds.push(q.desde) }
  if (q.hasta) { where.push('fecha <= ?'); binds.push(q.hasta) }
  if (q.q) {
    const like = '%' + R.cleanText(q.q).replace(/[\\%_]/g, m => '\\' + m) + '%'
    where.push(`(pieza_id LIKE ? ESCAPE '\\' OR componente LIKE ? ESCAPE '\\' OR guia_numero LIKE ? ESCAPE '\\' OR nota LIKE ? ESCAPE '\\' OR usuario LIKE ? ESCAPE '\\')`)
    binds.push(like, like, like, like, like)
  }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : ''
  const limit = Math.min(Math.max(parseInt(q.limit) || 100, 1), 500), offset = Math.max(parseInt(q.offset) || 0, 0)
  const [rows, total] = await Promise.all([
    db.prepare(`SELECT * FROM movements ${w} ORDER BY id DESC LIMIT ? OFFSET ?`).bind(...binds, limit, offset).all(),
    db.prepare(`SELECT COUNT(*) n FROM movements ${w}`).bind(...binds).first(),
  ])
  return c.json({ rows: rows.results, total: total.n })
})

// ---- the whole log in compact form: the analytics page computes turnover from it (public/static/shared/analytics.js)
const LOG_COLS = 'id, fecha, item_id, pieza_id, componente, tipo, estado_ant, estado_nuevo, ubic_ant, ubic_nueva, cant_ant, cant_nueva, unidad, guia_numero, costo_unitario, categoria, tipo_pieza'
app.get('/api/analytics/movements', async c => {
  const { results } = await c.env.DB.prepare(`SELECT ${LOG_COLS} FROM movements ORDER BY id`).all()
  return c.json({ rows: results })
})

// ---- lists
app.post('/api/catalogo', async c => {
  const db = c.env.DB, b = await body(c)
  const lista = b.lista, valor = R.cleanText(b.valor)
  const errors = []
  if (!['ubicacion', 'categoria', 'tipo'].includes(lista)) throw new ApiError(400, 'json_invalido')
  if (!valor) errors.push({ field: 'valor', code: 'requerido' })
  else if (valor.length > 80) errors.push({ field: 'valor', code: 'muy_largo' })
  let clase = null
  if (lista === 'ubicacion') {
    clase = b.clase
    if (!['BASE', 'POZO'].includes(clase)) errors.push({ field: 'clase', code: 'valor_no_permitido' })
  }
  if (errors.length) throw new ApiError(422, 'validacion', errors)
  if (await db.prepare('SELECT 1 FROM catalogo WHERE lista = ? AND valor = ? COLLATE NOCASE').bind(lista, valor).first()) throw new ApiError(409, 'catalogo_duplicado')
  await runBatch(db, [db.prepare('INSERT INTO catalogo (lista, valor, clase, orden) VALUES (?, ?, ?, 1000)').bind(lista, valor, clase)])
  return c.json({ catalogo: await loadCatalogo(db) }, 201)
})

app.delete('/api/catalogo/:id', async c => {
  const db = c.env.DB, id = intParam(c)
  const row = await db.prepare('SELECT * FROM catalogo WHERE id = ?').bind(id).first()
  if (!row) throw new ApiError(404, 'no_encontrado')
  if (row.clase === 'PENDIENTE') throw new ApiError(409, 'catalogo_fijo')
  const uso = row.lista === 'ubicacion'
    ? `EXISTS (SELECT 1 FROM items WHERE ubicacion = ?1) OR EXISTS (SELECT 1 FROM guias WHERE status IN ('BORRADOR','EMITIDA') AND (origen = ?1 OR destino = ?1))`
    : `EXISTS (SELECT 1 FROM items WHERE ${row.lista} = ?1)`
  if (await db.prepare(`SELECT 1 WHERE ${uso}`).bind(row.valor).first()) throw new ApiError(409, 'catalogo_en_uso')
  await runBatch(db, [guard(db, `NOT (${uso})`, row.valor), db.prepare('DELETE FROM catalogo WHERE id = ?').bind(id)])
  return c.json({ catalogo: await loadCatalogo(db) })
})

const SETTING_KEYS = ['empresa_nombre', 'empresa_ruc', 'empresa_direccion', 'guia_estab', 'guia_pto', 'guia_next', 'guia_digitos']
app.put('/api/settings', async c => {
  const db = c.env.DB, b = await body(c)
  const inp = b.settings || {}, errors = [], out = {}
  for (const k of SETTING_KEYS) {
    if (!(k in inp)) continue
    const v = R.cleanText(inp[k])
    if (k === 'guia_estab' || k === 'guia_pto') { if (!/^\d{3}$/.test(v)) errors.push({ field: k, code: 'tres_digitos' }) }
    else if (k === 'guia_next') { if (!/^\d{1,9}$/.test(v) || Number(v) < 1) errors.push({ field: k, code: 'entero_positivo' }) }
    else if (k === 'guia_digitos') { if (!/^\d$/.test(v) || Number(v) < 1) errors.push({ field: k, code: 'entero_positivo' }) }
    else if (v.length > 200) errors.push({ field: k, code: 'muy_largo' })
    out[k] = k === 'guia_next' ? String(Number(v)) : v
  }
  if (errors.length) throw new ApiError(422, 'validacion', errors)
  const keys = Object.keys(out)
  if (keys.length) await runBatch(db, keys.map(k => db.prepare('INSERT INTO settings (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor').bind(k, out[k])))
  return c.json({ settings: await loadSettings(db) })
})

// ---- load from Excel (the browser parses the file and sends rows; everything is validated again here)
app.post('/api/import', async c => {
  const db = c.env.DB, b = await body(c)
  const modo = b.modo
  if (!['agregar', 'reemplazar'].includes(modo)) throw new ApiError(400, 'json_invalido')
  const rows = Array.isArray(b.items) ? b.items : []
  if (!rows.length) throw new ApiError(400, 'sin_piezas')
  if (rows.length > 20000) throw new ApiError(400, 'demasiadas_piezas')
  const errors = [], items = [], seen = new Map()
  rows.forEach((raw, i) => {
    const fila = Number.isInteger(raw && raw.fila) ? raw.fila : i + 2
    const { value: v, errors: errs } = R.validateItem(raw || {})
    for (const e of errs) errors.push({ fila, pieza: v.pieza_id, ...e })
    if (v.pieza_key) {
      if (seen.has(v.pieza_key)) errors.push({ fila, pieza: v.pieza_id, field: 'pieza_id', code: 'duplicado_en_archivo', ref: seen.get(v.pieza_key) })
      else seen.set(v.pieza_key, fila)
    }
    v.fila_original = Number.isInteger(raw && raw.fila_original) ? raw.fila_original : null
    v.extra = raw && raw.extra && typeof raw.extra === 'object' && !Array.isArray(raw.extra) ? raw.extra : null
    items.push(v)
  })
  if (errors.length) throw new ApiError(422, 'validacion_archivo', errors.slice(0, 200))

  const stmts = []
  let nuevos = items, omitidas = []
  if (modo === 'reemplazar') {
    if (b.confirm !== 'REEMPLAZAR') throw new ApiError(400, 'falta_confirmacion')
    if (await db.prepare(`SELECT 1 FROM guias WHERE status = 'EMITIDA'`).first()) throw new ApiError(409, 'hay_guias_emitidas')
    stmts.push(guard(db, `NOT EXISTS (SELECT 1 FROM guias WHERE status = 'EMITIDA')`),
      db.prepare('DELETE FROM guia_lines'), db.prepare('DELETE FROM guias'), db.prepare('DELETE FROM movements'), db.prepare('DELETE FROM items'))
  } else {
    const { results } = await db.prepare('SELECT pieza_key FROM items').all()
    const have = new Set(results.map(r => r.pieza_key))
    nuevos = items.filter(v => !have.has(v.pieza_key))
    omitidas = items.filter(v => have.has(v.pieza_key)).map(v => v.pieza_id)
  }

  // lists: what the file declares plus what the rows use; unknown places are treated as wells
  const catIn = b.catalogo && typeof b.catalogo === 'object' ? b.catalogo : {}
  // class of each new place: the user's choice from the preview when valid, otherwise a guess
  const clasesIn = b.clases && typeof b.clases === 'object' ? b.clases : {}
  const claseDe = valor => {
    const g = R.guessClase(valor)
    return g !== 'PENDIENTE' && ['BASE', 'POZO'].includes(clasesIn[valor]) ? clasesIn[valor] : g
  }
  const cat = []
  for (const lista of ['ubicacion', 'categoria', 'tipo']) {
    const vals = []
    for (const x of Array.isArray(catIn[lista]) ? catIn[lista] : []) { const s = R.cleanText(x).slice(0, 80); if (s && !vals.includes(s)) vals.push(s) }
    for (const v of nuevos) if (!vals.includes(v[lista])) vals.push(v[lista])
    vals.forEach((valor, i) => cat.push({ lista, valor, clase: lista === 'ubicacion' ? claseDe(valor) : null, orden: 10 + i }))
  }
  for (const part of chunk(cat, 300)) stmts.push(db.prepare(
    `INSERT OR IGNORE INTO catalogo (lista, valor, clase, orden)
     SELECT json_extract(value,'$.lista'), json_extract(value,'$.valor'), json_extract(value,'$.clase'), json_extract(value,'$.orden') FROM json_each(?)`).bind(JSON.stringify(part)))

  const ts = nowIso(), hoy = ts.slice(0, 10)
  const archivo = R.cleanText(b.archivo).slice(0, 120)
  if (nuevos.length) {
    stmts.push(...insertItemsStatements(db, nuevos, ts))
    stmts.push(...movStatements(db, nuevos.map(v => ({ pieza_key: v.pieza_key, ts, fecha: v.fecha_ult_mov || hoy, pieza_id: v.pieza_id, componente: v.componente, tipo: 'IMPORT',
      estado_nuevo: v.estado, ubic_nueva: v.ubicacion, cant_nueva: v.cantidad, unidad: v.unidad, guia_numero: v.guia_ult, usuario: usr(b), nota: archivo ? `Saldo inicial: ${archivo}` : 'Saldo inicial', ...movSnap(v) }))))
  }
  await runBatch(db, stmts)
  return c.json({ insertadas: nuevos.length, omitidas })
})

app.get('/api/export', async c => {
  const db = c.env.DB
  const [items, movements, gs, lines] = await Promise.all([
    db.prepare(`SELECT ${ITEM_COLS}, extra FROM items ORDER BY COALESCE(fila_original, 1e9), id`).all(),
    db.prepare('SELECT * FROM movements ORDER BY id').all(),
    db.prepare('SELECT * FROM guias ORDER BY id').all(),
    db.prepare('SELECT * FROM guia_lines ORDER BY guia_id, orden').all(),
  ])
  return c.json({ items: items.results, movements: movements.results, guias: gs.results, lines: lines.results })
})

app.route('/api/guias', guias)

export default app
