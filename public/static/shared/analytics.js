// Analytics over the stock and the movement log. Pure functions (no DOM, no database), shared by the browser and the tests.
import { valorBruto } from './rules.js'

const blank = () => ({ registros: 0, unidades: 0, ft: 0, bruto: 0, registrado: 0, sin_costo: 0 })
function add(g, it) {
  g.registros++
  if (it.unidad === 'FT') g.ft += it.cantidad; else g.unidades += it.cantidad
  const b = valorBruto(it)
  if (b === null) g.sin_costo++; else g.bruto += b
  if (typeof it.valor_registrado === 'number') g.registrado += it.valor_registrado
}

/** Totals of a list of pieces. A piece without a unit cost is counted in sin_costo and adds nothing to bruto. */
export function totals(items) {
  const g = blank()
  for (const it of items) add(g, it)
  return g
}

/** Pieces grouped by keyFn, biggest value first. share = part of the total value (0..1). */
export function groupValue(items, keyFn) {
  const map = new Map(), total = blank()
  for (const it of items) {
    const k = keyFn(it)
    if (!map.has(k)) map.set(k, { key: k, ...blank() })
    add(map.get(k), it)
    add(total, it)
  }
  const rows = [...map.values()].sort((a, b) => b.bruto - a.bruto || b.registros - a.registros || String(a.key).localeCompare(String(b.key)))
  for (const r of rows) r.share = total.bruto > 0 ? r.bruto / total.bruto : 0
  return { rows, total }
}

/**
 * ABC classes by value. Groups are taken biggest first: A while the groups before it cover less than `a` of the value
 * (so class A always reaches that part), then B up to `b`, the rest is C. A group worth nothing is always C.
 * Groups in which no piece has a cost cannot be ranked: they are only counted (sin_precio).
 */
export function abc(items, keyFn, lim = { a: 0.8, b: 0.95 }) {
  const { rows, total } = groupValue(items, keyFn)
  const priced = rows.filter(r => r.sin_costo < r.registros)
  const resumen = { A: { n: 0, bruto: 0 }, B: { n: 0, bruto: 0 }, C: { n: 0, bruto: 0 } }
  const EPS = 1e-9
  let cum = 0
  for (const r of priced) {
    const before = total.bruto > 0 ? cum / total.bruto : 1
    r.clase = r.bruto <= 0 ? 'C' : before < lim.a - EPS ? 'A' : before < lim.b - EPS ? 'B' : 'C'
    cum += r.bruto
    r.cum = total.bruto > 0 ? cum / total.bruto : 0
    resumen[r.clase].n++
    resumen[r.clase].bruto += r.bruto
  }
  return { rows: priced, resumen, sin_precio: rows.length - priced.length, total }
}

export function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000)
}

/**
 * How long ago each piece last moved, counted from `hoy` (YYYY-MM-DD) by fecha_ult_mov.
 * Rows: one per age band ({ desde, hasta } in days, hasta null = open end), the last row = pieces with no date.
 */
export const AGE_LIMITS = [30, 90, 180, 365]
export function aging(items, hoy, limits = AGE_LIMITS) {
  const rows = limits.map((l, i) => ({ desde: i ? limits[i - 1] + 1 : 0, hasta: l, ...blank() }))
  rows.push({ desde: limits[limits.length - 1] + 1, hasta: null, ...blank() })
  const sinFecha = { desde: null, hasta: null, sin_fecha: true, ...blank() }
  const total = blank()
  for (const it of items) {
    add(total, it)
    const d = it.fecha_ult_mov ? daysBetween(it.fecha_ult_mov, hoy) : NaN
    if (Number.isNaN(d)) { add(sinFecha, it); continue }
    const age = Math.max(0, d) // a date after today counts as "just moved"
    add(rows.find(r => r.hasta === null || age <= r.hasta), it)
  }
  rows.push(sinFecha)
  for (const r of rows) r.share = total.bruto > 0 ? r.bruto / total.bruto : 0
  return { rows, total }
}

// ---------------------------------------------------------------- movement log

export const TIPOS_LOG = ['IMPORT', 'ALTA', 'EDICION', 'MOVIMIENTO', 'DIVISION', 'GUIA_EMITIDA', 'GUIA_RECIBIDA', 'GUIA_ANULADA', 'BAJA']

/**
 * The log replayed piece by piece, in the order it was written. Every row gets:
 *   existe     - the piece is still in stock after the row (a deletion or a merge back removes it)
 *   valor      - what the piece is worth after the row: quantity × the unit cost recorded with the row (0 when gone or cost unknown)
 *   antes      - what it was worth after its previous row (0 for its first row)
 *   delta      - valor - antes; the deltas of the whole log add up to the value of the stock
 *   sin_precio - the row has no unit cost
 */
export function ledger(rows) {
  const last = new Map()
  return [...rows].sort((a, b) => a.id - b.id).map(r => {
    const existe = r.ubic_nueva !== null && r.ubic_nueva !== undefined
    const sin_precio = typeof r.costo_unitario !== 'number'
    const valor = existe && !sin_precio && typeof r.cant_nueva === 'number' ? r.cant_nueva * r.costo_unitario : 0
    const key = r.item_id ?? `row:${r.id}`
    const antes = last.get(key) ?? 0
    last.set(key, valor)
    return { ...r, existe, valor, antes, delta: valor - antes, sin_precio }
  })
}

const flujoDe = r => (r.tipo === 'IMPORT' ? 'inicial' : r.tipo === 'ALTA' ? 'altas' : r.tipo === 'BAJA' ? 'bajas' : 'ajustes')
/** The piece a row is about: what it is after the operation, or what it was when the operation removed it. */
const piezaDe = r => { const q = r.cant_nueva || r.cant_ant || 0; return { q, v: r.sin_precio ? 0 : q * r.costo_unitario } }
const esTraslado = r => !!r.ubic_ant && !!r.ubic_nueva && r.ubic_ant !== r.ubic_nueva

/**
 * Report for the rows whose business date (fecha) is inside [desde, hasta] (either end may be empty).
 *   inicio / fin       - value of the stock before and after the period
 *   flujos             - what changed it: inicial (opening load), altas (manual entry), bajas (deletions, positive number),
 *                        ajustes (card edits; everything else nets to zero), so fin = inicio + inicial + altas - bajas + ajustes
 *   traslados, rutas, porLugar - pieces that changed place (manual movement or received guide), valued at quantity × cost
 *   porMes             - the same flows per month plus the value of the stock at the end of that month
 *   porTipo            - rows, distinct pieces and value of the pieces per kind of operation
 *   total_log          - value of the stock according to the whole log (to compare with the stock itself)
 */
export function movementReport(rows, { desde = '', hasta = '' } = {}) {
  const rep = {
    registros: 0, inicio: 0, fin: 0, total_log: 0, sin_precio: 0,
    flujos: { inicial: 0, altas: 0, bajas: 0, ajustes: 0 },
    traslados: { registros: 0, unidades: 0, ft: 0, valor: 0 },
    porMes: [], porTipo: [], rutas: [], porLugar: [],
  }
  const meses = new Map(), tipos = new Map(), rutas = new Map(), lugares = new Map()
  const get = (map, k, make) => { if (!map.has(k)) map.set(k, make()); return map.get(k) }

  for (const r of ledger(rows)) {
    rep.total_log += r.delta
    if (desde && r.fecha < desde) { rep.inicio += r.delta; continue }
    if (hasta && r.fecha > hasta) continue
    rep.registros++
    if (r.sin_precio) rep.sin_precio++

    const f = flujoDe(r), monto = f === 'bajas' ? -r.delta : r.delta
    rep.flujos[f] += monto
    const m = get(meses, r.fecha.slice(0, 7), () => ({ mes: r.fecha.slice(0, 7), registros: 0, inicial: 0, altas: 0, bajas: 0, ajustes: 0, traslado: 0, delta: 0, fin: 0 }))
    m.registros++; m[f] += monto; m.delta += r.delta

    const { q, v } = piezaDe(r)
    const tp = get(tipos, r.tipo, () => ({ tipo: r.tipo, registros: 0, piezas: new Set(), valor: 0 }))
    tp.registros++; tp.piezas.add(r.item_id ?? `row:${r.id}`); tp.valor += v

    if (esTraslado(r)) {
      const tr = rep.traslados
      tr.registros++; tr.valor += v
      if (r.unidad === 'FT') tr.ft += q; else tr.unidades += q
      m.traslado += v
      const ru = get(rutas, r.ubic_ant + '\u0000' + r.ubic_nueva, () => ({ origen: r.ubic_ant, destino: r.ubic_nueva, registros: 0, unidades: 0, ft: 0, valor: 0 }))
      ru.registros++; ru.valor += v
      if (r.unidad === 'FT') ru.ft += q; else ru.unidades += q
      const lugar = k => get(lugares, k, () => ({ lugar: k, entra_n: 0, entra: 0, sale_n: 0, sale: 0, saldo: 0 }))
      const a = lugar(r.ubic_ant), b = lugar(r.ubic_nueva)
      a.sale_n++; a.sale += v
      b.entra_n++; b.entra += v
    }
  }

  const fl = rep.flujos
  rep.fin = rep.inicio + fl.inicial + fl.altas - fl.bajas + fl.ajustes
  let running = rep.inicio
  rep.porMes = [...meses.values()].sort((a, b) => (a.mes < b.mes ? -1 : 1))
  for (const m of rep.porMes) { running += m.delta; m.fin = running }
  const orden = t => { const i = TIPOS_LOG.indexOf(t); return i < 0 ? TIPOS_LOG.length : i }
  rep.porTipo = [...tipos.values()].sort((a, b) => orden(a.tipo) - orden(b.tipo) || a.tipo.localeCompare(b.tipo)).map(x => ({ ...x, piezas: x.piezas.size }))
  rep.rutas = [...rutas.values()].sort((a, b) => b.valor - a.valor || b.registros - a.registros || a.origen.localeCompare(b.origen) || a.destino.localeCompare(b.destino))
  rep.porLugar = [...lugares.values()].map(l => ({ ...l, saldo: l.entra - l.sale })).sort((a, b) => (b.entra + b.sale) - (a.entra + a.sale) || a.lugar.localeCompare(b.lugar))
  return rep
}

// ---------------------------------------------------------------- time series for the charts

export const PASOS = ['dia', 'semana', 'mes']
export const MAX_BUCKETS = 120   // more columns than this are unreadable: the step is made coarser
const MAX_MESES = 600            // hard limit of the axis; anything earlier is folded into the opening value

/** First day of the bucket a date falls in. Weeks start on Monday. */
export function bucketStart(iso, paso) {
  if (paso === 'mes') return iso.slice(0, 7) + '-01'
  if (paso === 'semana') return addDays(iso, -((new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7))
  return iso
}
export function bucketNext(start, paso) {
  if (paso === 'mes') {
    const y = Number(start.slice(0, 4)), m = Number(start.slice(5, 7))
    return m === 12 ? `${String(y + 1).padStart(4, '0')}-01-01` : `${start.slice(0, 4)}-${String(m + 1).padStart(2, '0')}-01`
  }
  return addDays(start, paso === 'semana' ? 7 : 1)
}
function bucketCount(a, b, paso) {
  if (paso === 'mes') return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)) + 1
  if (paso === 'semana') return Math.floor(daysBetween(bucketStart(a, 'semana'), b) / 7) + 1
  return daysBetween(a, b) + 1
}
/** Step that gives a readable number of columns for a period. */
export function autoPaso(desde, hasta) {
  const d = daysBetween(desde, hasta) + 1
  return d <= 45 ? 'dia' : d <= 400 ? 'semana' : 'mes'
}

/**
 * The same flows as movementReport, cut into consecutive buckets (no gaps) for the charts.
 *   paso   - 'dia' | 'semana' | 'mes'; empty = chosen from the length of the period. Made coarser when it would give too many columns.
 *   hoy    - when the period has no end, the axis runs at least to this date
 * Returns { paso, inicio, buckets, recortado }; every bucket: { key, desde, hasta, registros, inicial, altas, bajas, ajustes,
 * delta, fin (value of the stock at the end of the bucket), traslado, traslado_n, ops: { TIPO: rows } }.
 */
export function timeSeries(rows, { desde = '', hasta = '', paso = '', hoy = '' } = {}) {
  let inicio = 0, first = '', last = ''
  const dentro = []
  for (const r of ledger(rows)) {
    if (desde && r.fecha < desde) { inicio += r.delta; continue }
    if (hasta && r.fecha > hasta) continue
    dentro.push(r)
    if (!first || r.fecha < first) first = r.fecha
    if (!last || r.fecha > last) last = r.fecha
  }
  let a = desde || first
  let b = hasta || (hoy > last ? hoy : last)
  let p = PASOS.includes(paso) ? paso : ''
  if (!a) return { paso: p || 'dia', inicio, buckets: [], recortado: false }
  if (!b || b < a) b = a
  p ||= autoPaso(a, b)
  while (p !== 'mes' && bucketCount(a, b, p) > MAX_BUCKETS) p = PASOS[PASOS.indexOf(p) + 1]
  let recortado = false
  if (p === 'mes' && bucketCount(a, b, p) > MAX_MESES) {
    recortado = true
    const y = Number(b.slice(0, 4)) * 12 + Number(b.slice(5, 7)) - 1 - (MAX_MESES - 1)
    a = `${String(Math.floor(y / 12)).padStart(4, '0')}-${String(y % 12 + 1).padStart(2, '0')}-01`
  }

  const buckets = [], index = new Map()
  for (let st = bucketStart(a, p); st <= b; st = bucketNext(st, p)) {
    const end = addDays(bucketNext(st, p), -1)
    const bk = { key: st, desde: st < a ? a : st, hasta: end > b ? b : end, registros: 0, inicial: 0, altas: 0, bajas: 0, ajustes: 0, delta: 0, fin: 0, traslado: 0, traslado_n: 0, ops: {} }
    index.set(st, bk); buckets.push(bk)
  }
  for (const r of dentro) {
    if (r.fecha < a) { inicio += r.delta; continue }
    const bk = index.get(bucketStart(r.fecha, p))
    const f = flujoDe(r)
    bk.registros++
    bk[f] += f === 'bajas' ? -r.delta : r.delta
    bk.delta += r.delta
    bk.ops[r.tipo] = (bk.ops[r.tipo] || 0) + 1
    if (esTraslado(r)) { bk.traslado += piezaDe(r).v; bk.traslado_n++ }
  }
  let running = inicio
  for (const bk of buckets) { running += bk.delta; bk.fin = running }
  return { paso: p, inicio, buckets, recortado }
}

/** Round axis for values between lo and hi: { min, max, step, ticks }. entero = whole numbers only (counts). */
export function niceTicks(lo, hi, n = 4, entero = false) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) { lo = 0; hi = 1 }
  if (!(hi > lo)) hi = lo + 1
  const raw = (hi - lo) / n
  let mag = 10 ** Math.floor(Math.log10(raw))
  if (entero && mag < 1) mag = 1
  const f = raw / mag
  const step = (entero ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10]).find(c => f <= c + 1e-9) * mag
  const fix = v => Number(v.toPrecision(12))
  const min = fix(Math.floor(lo / step + 1e-9) * step), max = fix(Math.ceil(hi / step - 1e-9) * step)
  const ticks = []
  for (let i = 0; fix(min + i * step) <= max + step * 1e-9; i++) ticks.push(fix(min + i * step))
  return { min, max, step, ticks }
}
