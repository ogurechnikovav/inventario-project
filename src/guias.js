// Transport documents (guias de remision): BORRADOR -> EMITIDA (pieces in transit) -> RECIBIDA, or ANULADA.
import { Hono } from 'hono'
import * as R from '../public/static/shared/rules.js'
import { ApiError, nowIso, guard, runBatch, chunk, movStatements, movSnap, loadCatalogo, claseMap, loadSettings, itemsByIds } from './db.js'
import { body, usr, intParam, checkFecha, guardItems } from './http.js'

export const guias = new Hono()

const TEXT = { motivo: 120, punto_partida: 200, punto_llegada: 200, dest_nombre: 200, dest_ruc: 20, transp_nombre: 200, transp_ruc: 20, transp_placa: 20, observaciones: 1000 }
const GUIA_FIELDS = ['origen', 'destino', 'estado_destino', 'motivo', 'fecha_emision', 'fecha_inicio', 'fecha_fin', 'punto_partida', 'punto_llegada', 'dest_nombre', 'dest_ruc', 'transp_nombre', 'transp_ruc', 'transp_placa', 'observaciones']
const REQUIRED_TO_ISSUE = ['motivo', 'transp_nombre', 'transp_placa']

/** A place as it is spelled in the catalogue: case, spaces and look-alike letters do not make a new place. */
function matchLugar(valor, clases) {
  if (clases.has(valor)) return valor
  const k = R.piezaKey(valor)
  for (const v of clases.keys()) if (R.piezaKey(v) === k) return v
  return null
}

/**
 * allowNew (drafts only): the destination may be a place typed by hand that is not in the catalogue yet.
 * It then needs its class (destino_clase) and is returned as `nuevo`, to be added together with the draft.
 */
function readGuia(raw, clases, allowNew = false) {
  raw = raw || {}
  const errors = [], g = {}
  const err = (field, code) => errors.push({ field, code })
  g.origen = R.cleanText(raw.origen)
  if (!g.origen) err('origen', 'requerido')
  else if (!clases.has(g.origen)) err('origen', 'no_en_catalogo')
  else if (clases.get(g.origen) === 'PENDIENTE') err('origen', 'ubicacion_pendiente')

  let nuevo = null, claseDest = null
  g.destino = R.cleanText(raw.destino)
  if (!g.destino) err('destino', 'requerido')
  else {
    const known = matchLugar(g.destino, clases)
    if (known) {
      g.destino = known
      claseDest = clases.get(known)
      if (claseDest === 'PENDIENTE') err('destino', 'ubicacion_pendiente')
    } else if (!allowNew) err('destino', 'no_en_catalogo')
    else if (g.destino.length > 80) err('destino', 'muy_largo')
    else if (!raw.destino_clase) err('destino_clase', 'requerido')
    else if (!['BASE', 'POZO'].includes(raw.destino_clase)) err('destino_clase', 'valor_no_permitido')
    else { claseDest = raw.destino_clase; nuevo = { valor: g.destino, clase: claseDest } }
  }
  const lugaresOk = !errors.length
  if (lugaresOk && g.origen === g.destino) err('destino', 'igual_origen')
  g.estado_destino = R.cleanText(raw.estado_destino) || null
  if (g.estado_destino && lugaresOk && !R.estadosDestino(claseDest).includes(g.estado_destino)) err('estado_destino', 'estado_no_valido_destino')
  g.fecha_emision = R.cleanText(raw.fecha_emision)
  if (!g.fecha_emision) err('fecha_emision', 'requerido')
  else checkFecha(g.fecha_emision, 'fecha_emision', errors)
  for (const f of ['fecha_inicio', 'fecha_fin']) {
    g[f] = R.cleanText(raw[f]) || null
    if (g[f] && !R.isIsoDate(g[f])) err(f, 'fecha_invalida')
  }
  if (g.fecha_inicio && g.fecha_fin && R.isIsoDate(g.fecha_inicio) && R.isIsoDate(g.fecha_fin) && g.fecha_fin < g.fecha_inicio) err('fecha_fin', 'fin_antes_de_inicio')
  for (const [f, max] of Object.entries(TEXT)) {
    g[f] = R.cleanText(raw[f]) || null
    if (g[f] && g[f].length > max) err(f, 'muy_largo')
  }
  return { g, errors, nuevo }
}

function readLines(raw) {
  if (!Array.isArray(raw) || !raw.length) throw new ApiError(422, 'validacion', [{ field: 'lineas', code: 'requerido' }])
  if (raw.length > R.MAX_LINEAS_GUIA) throw new ApiError(422, 'validacion', [{ field: 'lineas', code: 'demasiadas_lineas' }])
  const seen = new Set(), out = []
  for (const l of raw) {
    if (!l || !Number.isInteger(l.item_id) || seen.has(l.item_id)) throw new ApiError(400, 'json_invalido')
    seen.add(l.item_id)
    out.push({ item_id: l.item_id, cantidad: R.parseNum(l.cantidad) })
  }
  return out
}

/** Every line must be a piece that is physically at the origin, free, with a quantity it really has. */
function checkLines(lines, items, origen) {
  const problems = []
  for (const l of lines) {
    const it = items.get(l.item_id)
    if (!it) { problems.push({ id: l.item_id, pieza: l.pieza_id, code: 'no_existe' }); continue }
    const p = code => problems.push({ id: it.id, pieza: it.pieza_id, code })
    if (it.guia_abierta_id) { p('pieza_en_transito'); continue }
    if (it.ubicacion !== origen) { p('no_esta_en_origen'); continue }
    const q = l.cantidad
    if (q === null || Number.isNaN(q) || q <= 0) { p('cantidad_invalida'); continue }
    l.cantidad = R.roundQty(q)
    if (l.cantidad <= 0) { p('cantidad_invalida'); continue }
    if (it.unidad === 'Unidad' && !Number.isInteger(l.cantidad)) { p('unidad_entera'); continue }
    if (l.cantidad > it.cantidad) p('cantidad_excede')
  }
  return problems
}

function lineStatements(db, guiaRef, lines, items) {
  const rows = lines.map((l, i) => {
    const it = items.get(l.item_id)
    return { orden: i + 1, item_id: it.id, pieza_id: it.pieza_id, serial: it.serial, componente: it.componente, unidad: it.unidad, cantidad: l.cantidad }
  })
  return chunk(rows, 200).map(part => db.prepare(
    `INSERT INTO guia_lines (guia_id, orden, item_id, pieza_id, serial, componente, unidad, cantidad)
     SELECT (SELECT id FROM guias WHERE ${guiaRef.col} = ?), json_extract(value,'$.orden'), json_extract(value,'$.item_id'), json_extract(value,'$.pieza_id'),
            json_extract(value,'$.serial'), json_extract(value,'$.componente'), json_extract(value,'$.unidad'), json_extract(value,'$.cantidad')
     FROM json_each(?)`).bind(guiaRef.val, JSON.stringify(part)))
}

async function loadGuia(db, id) {
  const guia = await db.prepare('SELECT * FROM guias WHERE id = ?').bind(id).first()
  if (!guia) throw new ApiError(404, 'no_encontrado')
  const { results } = await db.prepare(
    `SELECT l.*, i.cantidad AS item_cantidad, i.estado AS item_estado, i.ubicacion AS item_ubicacion, i.guia_abierta_id AS item_guia_abierta, i.pieza_id AS item_pieza_id
     FROM guia_lines l LEFT JOIN items i ON i.id = l.item_id WHERE l.guia_id = ? ORDER BY l.orden`).bind(id).all()
  return { guia, lineas: results }
}

async function getGuia(db, id, rev, status) {
  const g = await db.prepare('SELECT * FROM guias WHERE id = ?').bind(id).first()
  if (!g) throw new ApiError(404, 'no_encontrado')
  if (g.rev !== rev) throw new ApiError(409, 'conflicto')
  if (g.status !== status) throw new ApiError(409, 'estado_guia', { status: g.status })
  return g
}
const guardGuia = (db, g) => guard(db, 'EXISTS (SELECT 1 FROM guias WHERE id = ? AND rev = ? AND status = ?)', g.id, g.rev, g.status)

guias.get('/', async c => {
  const { results } = await c.env.DB.prepare(
    `SELECT g.id, g.numero, g.status, g.origen, g.destino, g.motivo, g.fecha_emision, g.fecha_recepcion, g.transp_nombre, g.transp_placa, g.usuario, g.rev, g.updated_at,
            (SELECT COUNT(*) FROM guia_lines l WHERE l.guia_id = g.id) AS lineas
     FROM guias g ORDER BY g.id DESC`).all()
  return c.json({ guias: results })
})

guias.get('/:id', async c => c.json(await loadGuia(c.env.DB, intParam(c))))

// ---- draft
async function readDraft(db, b) {
  const clases = claseMap(await loadCatalogo(db))
  const { g, errors, nuevo } = readGuia(b.guia, clases, true)
  if (errors.length) throw new ApiError(422, 'validacion', errors)
  const lines = readLines(b.lineas)
  const items = await itemsByIds(db, lines.map(l => l.item_id))
  const problems = checkLines(lines, items, g.origen)
  if (problems.length) throw new ApiError(422, 'piezas_con_problemas', problems)
  // a destination typed by hand joins the catalogue in the same transaction as the draft
  const pre = nuevo ? [db.prepare(`INSERT OR IGNORE INTO catalogo (lista, valor, clase, orden) VALUES ('ubicacion', ?, ?, 1000)`).bind(nuevo.valor, nuevo.clase)] : []
  return { g, lines, items, pre }
}

guias.post('/', async c => {
  const db = c.env.DB, b = await body(c)
  const { g, lines, items, pre } = await readDraft(db, b)
  const ts = nowIso(), uid = crypto.randomUUID()
  await runBatch(db, [
    ...pre,
    db.prepare(`INSERT INTO guias (uid, status, ${GUIA_FIELDS.join(', ')}, usuario, created_at, updated_at) VALUES (?, 'BORRADOR', ${GUIA_FIELDS.map(() => '?').join(', ')}, ?, ?, ?)`)
      .bind(uid, ...GUIA_FIELDS.map(f => g[f] ?? null), usr(b), ts, ts),
    ...lineStatements(db, { col: 'uid', val: uid }, lines, items),
  ])
  const row = await db.prepare('SELECT id FROM guias WHERE uid = ?').bind(uid).first()
  return c.json(await loadGuia(db, row.id), 201)
})

guias.put('/:id', async c => {
  const db = c.env.DB, b = await body(c), id = intParam(c)
  const cur = await getGuia(db, id, b.rev, 'BORRADOR')
  const { g, lines, items, pre } = await readDraft(db, b)
  await runBatch(db, [
    guardGuia(db, cur),
    ...pre,
    db.prepare(`UPDATE guias SET ${GUIA_FIELDS.map(f => `${f} = ?`).join(', ')}, usuario = COALESCE(?, usuario), rev = rev + 1, updated_at = ? WHERE id = ?`)
      .bind(...GUIA_FIELDS.map(f => g[f] ?? null), usr(b), nowIso(), id),
    db.prepare('DELETE FROM guia_lines WHERE guia_id = ?').bind(id),
    ...lineStatements(db, { col: 'id', val: id }, lines, items),
  ])
  return c.json(await loadGuia(db, id))
})

guias.delete('/:id', async c => {
  const db = c.env.DB, b = await body(c), id = intParam(c)
  const cur = await getGuia(db, id, b.rev, 'BORRADOR')
  await runBatch(db, [guardGuia(db, cur), db.prepare('DELETE FROM guia_lines WHERE guia_id = ?').bind(id), db.prepare('DELETE FROM guias WHERE id = ?').bind(id)])
  return c.json({ ok: true })
})

// ---- issue: the number is assigned and the pieces leave (estado = En tránsito)
guias.post('/:id/emitir', async c => {
  const db = c.env.DB, b = await body(c), id = intParam(c)
  const g = await getGuia(db, id, b.rev, 'BORRADOR')
  const [cat, settings] = await Promise.all([loadCatalogo(db), loadSettings(db)])
  const { errors } = readGuia(g, claseMap(cat))
  for (const f of REQUIRED_TO_ISSUE) if (!g[f]) errors.push({ field: f, code: 'requerido' })

  const next = Number(settings.guia_next)
  let numero = null, counter = null
  const manual = R.cleanText(b.numero)
  if (manual) {
    const m = manual.match(/^(\d{3})-(\d{3})-(\d{1,9})$/)
    if (!m || Number(m[3]) < 1) errors.push({ field: 'numero', code: 'formato_numero' })
    else {
      numero = R.formatGuiaNumero(m[1], m[2], Number(m[3]), settings.guia_digitos)
      if (m[1] === settings.guia_estab && m[2] === settings.guia_pto && Number(m[3]) >= next) counter = Number(m[3]) + 1
    }
  } else {
    numero = R.formatGuiaNumero(settings.guia_estab, settings.guia_pto, next, settings.guia_digitos)
    counter = next + 1
  }
  if (errors.length) throw new ApiError(422, 'validacion', errors)
  if (await db.prepare('SELECT 1 FROM guias WHERE numero = ?').bind(numero).first()) throw new ApiError(409, 'numero_duplicado', { numero })

  const { results: lines } = await db.prepare('SELECT * FROM guia_lines WHERE guia_id = ? ORDER BY orden').bind(id).all()
  if (!lines.length) throw new ApiError(422, 'validacion', [{ field: 'lineas', code: 'requerido' }])
  const items = await itemsByIds(db, lines.map(l => l.item_id))
  const problems = checkLines(lines, items, g.origen)
  if (problems.length) throw new ApiError(422, 'piezas_con_problemas', problems)

  // IDs already used, including pieces split by earlier guides (even annulled ones): never hand out the same ID twice
  const [keys, usados] = await Promise.all([db.prepare('SELECT pieza_key FROM items').all(), db.prepare('SELECT DISTINCT pieza_id FROM guia_lines').all()])
  const taken = new Set(keys.results.map(r => r.pieza_key))
  for (const r of usados.results) taken.add(R.piezaKey(r.pieza_id))

  const ts = nowIso(), usuario = usr(b) || g.usuario
  const full = [], fullLines = [], splits = [], parents = [], splitLines = [], logs = []
  for (const l of lines) {
    const it = items.get(l.item_id)
    const log = { ts, fecha: g.fecha_emision, componente: it.componente, tipo: 'GUIA_EMITIDA', estado_ant: it.estado, estado_nuevo: R.ESTADO_TRANSITO,
      ubic_ant: g.origen, ubic_nueva: g.origen, unidad: it.unidad, guia_numero: numero, usuario, nota: `${g.origen} → ${g.destino}`, ...movSnap(it) }
    const snap = { id: l.id, estado_ant: it.estado, fecha_ant: it.fecha_ult_mov, guia_ant: it.guia_ult }
    if (l.cantidad === it.cantidad) {
      full.push(it.id)
      fullLines.push(snap)
      logs.push({ ...log, item_id: it.id, pieza_id: it.pieza_id, cant_ant: it.cantidad, cant_nueva: it.cantidad })
    } else {
      const nuevoId = R.nextSplitId(it.pieza_id, it.unidad, taken)
      const key = R.piezaKey(nuevoId)
      taken.add(key)
      const mov = typeof it.valor_registrado === 'number' && it.cantidad > 0 ? R.roundMoney(it.valor_registrado * l.cantidad / it.cantidad) : null
      const resto = R.roundQty(it.cantidad - l.cantidad)
      splits.push({ pieza_id: nuevoId, pieza_key: key, serial: it.serial, componente: it.componente, posicion_sello: it.posicion_sello, estado: R.ESTADO_TRANSITO,
        ubicacion: it.ubicacion, categoria: it.categoria, tipo: it.tipo, unidad: it.unidad, cantidad: l.cantidad, costo_unitario: it.costo_unitario, valor_registrado: mov,
        observaciones: `Separado de ${it.pieza_id} por guía ${numero}` })
      parents.push({ id: it.id, cantidad: resto, valor_registrado: mov === null ? it.valor_registrado : R.roundMoney(it.valor_registrado - mov) })
      splitLines.push({ ...snap, key, parent: it.id, pieza_id: nuevoId, valor_reg_mov: mov })
      logs.push({ item_id: it.id, pieza_id: it.pieza_id, ts, fecha: g.fecha_emision, componente: it.componente, tipo: 'DIVISION', estado_ant: it.estado, estado_nuevo: it.estado,
        ubic_ant: it.ubicacion, ubic_nueva: it.ubicacion, cant_ant: it.cantidad, cant_nueva: resto, unidad: it.unidad, guia_numero: numero, usuario,
        nota: `Se separan ${l.cantidad} ${it.unidad} como ${nuevoId}`, ...movSnap(it) })
      logs.push({ ...log, pieza_key: key, pieza_id: nuevoId, cant_ant: null, cant_nueva: l.cantidad })
    }
  }

  const SPLIT_COLS = ['pieza_id', 'pieza_key', 'serial', 'componente', 'posicion_sello', 'estado', 'ubicacion', 'categoria', 'tipo', 'unidad', 'cantidad', 'costo_unitario', 'valor_registrado', 'observaciones']
  const stmts = [
    guardGuia(db, g),
    guard(db, `(SELECT valor FROM settings WHERE clave = 'guia_next') = ?`, settings.guia_next),
    ...guardItems(db, lines.map(l => ({ id: l.item_id, rev: items.get(l.item_id).rev }))),
    db.prepare(`UPDATE guias SET status = 'EMITIDA', numero = ?, usuario = ?, rev = rev + 1, updated_at = ? WHERE id = ?`).bind(numero, usuario, ts, id),
  ]
  if (splits.length) {
    stmts.push(
      db.prepare(`INSERT INTO items (${SPLIT_COLS.join(', ')}, fecha_ult_mov, guia_ult, guia_abierta_id, created_at, updated_at)
                  SELECT ${SPLIT_COLS.map(f => `json_extract(value,'$.${f}')`).join(', ')}, ?, ?, ?, ?, ? FROM json_each(?)`).bind(g.fecha_emision, numero, id, ts, ts, JSON.stringify(splits)),
      db.prepare(`UPDATE items SET cantidad = json_extract(j.value,'$.cantidad'), valor_registrado = json_extract(j.value,'$.valor_registrado'),
                         fecha_ult_mov = ?, guia_ult = ?, rev = items.rev + 1, updated_at = ?
                  FROM json_each(?) j WHERE items.id = json_extract(j.value,'$.id')`).bind(g.fecha_emision, numero, ts, JSON.stringify(parents)),
      db.prepare(`UPDATE guia_lines SET item_id = (SELECT id FROM items WHERE pieza_key = json_extract(j.value,'$.key')), parent_item_id = json_extract(j.value,'$.parent'),
                         pieza_id = json_extract(j.value,'$.pieza_id'), estado_ant = json_extract(j.value,'$.estado_ant'), fecha_ant = json_extract(j.value,'$.fecha_ant'),
                         guia_ant = json_extract(j.value,'$.guia_ant'), valor_reg_mov = json_extract(j.value,'$.valor_reg_mov')
                  FROM json_each(?) j WHERE guia_lines.id = json_extract(j.value,'$.id')`).bind(JSON.stringify(splitLines)))
  }
  if (full.length) {
    stmts.push(
      db.prepare(`UPDATE items SET estado = ?, guia_abierta_id = ?, fecha_ult_mov = ?, guia_ult = ?, rev = rev + 1, updated_at = ? WHERE id IN (SELECT value FROM json_each(?))`)
        .bind(R.ESTADO_TRANSITO, id, g.fecha_emision, numero, ts, JSON.stringify(full)),
      db.prepare(`UPDATE guia_lines SET estado_ant = json_extract(j.value,'$.estado_ant'), fecha_ant = json_extract(j.value,'$.fecha_ant'), guia_ant = json_extract(j.value,'$.guia_ant')
                  FROM json_each(?) j WHERE guia_lines.id = json_extract(j.value,'$.id')`).bind(JSON.stringify(fullLines)))
  }
  stmts.push(...movStatements(db, logs))
  if (counter !== null) stmts.push(db.prepare(`UPDATE settings SET valor = ? WHERE clave = 'guia_next'`).bind(String(counter)))
  await runBatch(db, stmts)
  return c.json(await loadGuia(db, id))
})

const TRAVEL_COLS = 'id, pieza_id, componente, estado, ubicacion, categoria, tipo, unidad, cantidad, costo_unitario, valor_registrado, fecha_ult_mov, guia_ult, guia_abierta_id, rev'
async function travelling(db, g, lines) {
  const { results } = await db.prepare(`SELECT ${TRAVEL_COLS} FROM items WHERE guia_abierta_id = ?`).bind(g.id).all()
  const map = new Map(results.map(r => [r.id, r]))
  if (results.length !== lines.length || lines.some(l => !map.has(l.item_id))) throw new ApiError(409, 'conflicto')
  return map
}
const guardTravelling = (db, g, n) => guard(db, '(SELECT COUNT(*) FROM items WHERE guia_abierta_id = ?) = ?', g.id, n)

// ---- reception: the pieces arrive at the destination
guias.post('/:id/recibir', async c => {
  const db = c.env.DB, b = await body(c), id = intParam(c)
  const g = await getGuia(db, id, b.rev, 'EMITIDA')
  const errors = []
  if (checkFecha(b.fecha, 'fecha', errors) && b.fecha < g.fecha_emision) errors.push({ field: 'fecha', code: 'fecha_anterior_emision' })
  const clases = claseMap(await loadCatalogo(db))
  const estado = R.cleanText(b.estado) || g.estado_destino
  if (!estado) errors.push({ field: 'estado', code: 'requerido' })
  else if (!R.estadosDestino(clases.get(g.destino)).includes(estado)) errors.push({ field: 'estado', code: 'estado_no_valido_destino' })
  const nota = R.cleanText(b.nota).slice(0, 500) || null
  if (errors.length) throw new ApiError(422, 'validacion', errors)

  const { results: lines } = await db.prepare('SELECT * FROM guia_lines WHERE guia_id = ? ORDER BY orden').bind(id).all()
  const trav = await travelling(db, g, lines)
  const ts = nowIso(), usuario = usr(b)
  const logs = lines.map(l => {
    const t = trav.get(l.item_id)
    return { item_id: t.id, ts, fecha: b.fecha, pieza_id: t.pieza_id, componente: t.componente, tipo: 'GUIA_RECIBIDA', estado_ant: t.estado, estado_nuevo: estado,
      ubic_ant: t.ubicacion, ubic_nueva: g.destino, cant_ant: t.cantidad, cant_nueva: t.cantidad, unidad: t.unidad, guia_numero: g.numero, usuario, nota, ...movSnap(t) }
  })
  await runBatch(db, [
    guardGuia(db, g),
    guardTravelling(db, g, lines.length),
    db.prepare(`UPDATE guias SET status = 'RECIBIDA', fecha_recepcion = ?, nota_recepcion = ?, estado_destino = ?, rev = rev + 1, updated_at = ? WHERE id = ?`).bind(b.fecha, nota, estado, ts, id),
    db.prepare(`UPDATE items SET estado = ?, ubicacion = ?, fecha_ult_mov = ?, guia_ult = ?, guia_abierta_id = NULL, rev = rev + 1, updated_at = ? WHERE guia_abierta_id = ?`)
      .bind(estado, g.destino, b.fecha, g.numero, ts, id),
    ...movStatements(db, logs),
  ])
  return c.json(await loadGuia(db, id))
})

// ---- annulment of an issued guide: the pieces go back to what they were; the number is not reused
guias.post('/:id/anular', async c => {
  const db = c.env.DB, b = await body(c), id = intParam(c)
  const g = await getGuia(db, id, b.rev, 'EMITIDA')
  const motivo = R.cleanText(b.motivo).slice(0, 500)
  if (!motivo) throw new ApiError(422, 'validacion', [{ field: 'motivo', code: 'requerido' }])
  const { results: lines } = await db.prepare('SELECT * FROM guia_lines WHERE guia_id = ? ORDER BY orden').bind(id).all()
  const trav = await travelling(db, g, lines)
  const parents = await itemsByIds(db, lines.filter(l => l.parent_item_id).map(l => l.parent_item_id))
  const ts = nowIso(), usuario = usr(b), hoy = ts.slice(0, 10)
  const restore = [], merges = [], borrar = [], logs = []
  for (const l of lines) {
    const t = trav.get(l.item_id)
    const p = l.parent_item_id ? parents.get(l.parent_item_id) : null
    const base = { ts, fecha: hoy, componente: t.componente, tipo: 'GUIA_ANULADA', unidad: t.unidad, guia_numero: g.numero, usuario, ...movSnap(t) }
    // A split piece returns into the piece it was taken from only if that piece is still as we left it.
    if (p && !p.guia_abierta_id && p.ubicacion === g.origen && p.estado === l.estado_ant && p.unidad === t.unidad) {
      const intacta = p.guia_ult === g.numero
      merges.push({ id: p.id, rev: p.rev, line: l.id, cantidad: R.roundQty(p.cantidad + t.cantidad),
        valor_registrado: l.valor_reg_mov === null ? p.valor_registrado : R.roundMoney((p.valor_registrado ?? 0) + l.valor_reg_mov),
        fecha_ult_mov: intacta ? l.fecha_ant : p.fecha_ult_mov, guia_ult: intacta ? l.guia_ant : p.guia_ult })
      borrar.push(t.id)
      logs.push({ ...base, item_id: t.id, pieza_id: t.pieza_id, estado_ant: t.estado, ubic_ant: t.ubicacion, cant_ant: t.cantidad, cant_nueva: 0, nota: `Reintegrado a ${p.pieza_id}. ${motivo}` })
      logs.push({ ...base, item_id: p.id, pieza_id: p.pieza_id, estado_ant: p.estado, estado_nuevo: p.estado, ubic_ant: p.ubicacion, ubic_nueva: p.ubicacion,
        cant_ant: p.cantidad, cant_nueva: R.roundQty(p.cantidad + t.cantidad), nota: `Reintegro de ${t.pieza_id}. ${motivo}`, ...movSnap(p) })
    } else {
      restore.push({ id: t.id, estado: l.estado_ant, fecha_ult_mov: l.fecha_ant, guia_ult: l.guia_ant })
      logs.push({ ...base, item_id: t.id, pieza_id: t.pieza_id, estado_ant: t.estado, estado_nuevo: l.estado_ant, ubic_ant: t.ubicacion, ubic_nueva: t.ubicacion,
        cant_ant: t.cantidad, cant_nueva: t.cantidad, nota: motivo })
    }
  }
  const stmts = [
    guardGuia(db, g),
    guardTravelling(db, g, lines.length),
    ...(merges.length ? guardItems(db, merges.map(m => ({ id: m.id, rev: m.rev }))) : []),
    db.prepare(`UPDATE guias SET status = 'ANULADA', motivo_anulacion = ?, rev = rev + 1, updated_at = ? WHERE id = ?`).bind(motivo, ts, id),
  ]
  if (restore.length) stmts.push(db.prepare(
    `UPDATE items SET estado = json_extract(j.value,'$.estado'), fecha_ult_mov = json_extract(j.value,'$.fecha_ult_mov'), guia_ult = json_extract(j.value,'$.guia_ult'),
            guia_abierta_id = NULL, rev = items.rev + 1, updated_at = ?
     FROM json_each(?) j WHERE items.id = json_extract(j.value,'$.id')`).bind(ts, JSON.stringify(restore)))
  if (merges.length) stmts.push(
    db.prepare(`UPDATE items SET cantidad = json_extract(j.value,'$.cantidad'), valor_registrado = json_extract(j.value,'$.valor_registrado'),
                       fecha_ult_mov = json_extract(j.value,'$.fecha_ult_mov'), guia_ult = json_extract(j.value,'$.guia_ult'), rev = items.rev + 1, updated_at = ?
                FROM json_each(?) j WHERE items.id = json_extract(j.value,'$.id')`).bind(ts, JSON.stringify(merges)),
    db.prepare('DELETE FROM items WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(borrar)),
    db.prepare(`UPDATE guia_lines SET item_id = parent_item_id WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(merges.map(m => m.line))))
  stmts.push(...movStatements(db, logs))
  await runBatch(db, stmts)
  return c.json(await loadGuia(db, id))
})
