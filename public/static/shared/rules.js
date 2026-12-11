// Business rules shared by the server (src/) and the browser (public/static/).
// Pure functions only: no DOM, no database.

export const ESTADOS = [
  'Disponible', 'Instalado', 'En locación (no instalado)', 'En tránsito',
  'Cuarentena', 'Por verificar', 'En reparación', 'Obsoleto',
]
export const ESTADO_TRANSITO = 'En tránsito'
export const UNIDADES = ['Unidad', 'FT']
export const SELLOS = ['UT', 'LT']
export const TIPO_SELLO = 'Motor Protector'
export const CLASES = ['BASE', 'POZO', 'PENDIENTE']
export const MAX_LINEAS_GUIA = 200

// Cyrillic letters that look like Latin ones: plates are often typed on a Russian keyboard.
const HOMO = { 'А': 'A', 'В': 'B', 'Е': 'E', 'К': 'K', 'М': 'M', 'Н': 'H', 'О': 'O', 'Р': 'P', 'С': 'C', 'Т': 'T', 'Х': 'X', 'У': 'Y' }

export function cleanText(v) {
  if (v === null || v === undefined) return ''
  return String(v).replace(/\s+/g, ' ').trim()
}

/** Key used for uniqueness and search: case, spaces and look-alike letters do not matter. */
export function piezaKey(v) {
  const s = cleanText(v).toUpperCase().replace(/\s+/g, '')
  let out = ''
  for (const ch of s) out += HOMO[ch] || ch
  return out
}

export function roundQty(n) { return Math.round(n * 1e4) / 1e4 }
export function roundMoney(n) { return Math.round(n * 1e6) / 1e6 }

/** Number from a cell or a typed value. Accepts a decimal comma. Returns null for blank, NaN for garbage. */
export function parseNum(v) {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN
  let s = String(v).trim().replace(/\s/g, '')
  if (s === '') return null
  const dot = s.lastIndexOf('.'), comma = s.lastIndexOf(',')
  if (dot >= 0 && comma >= 0) s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else if (comma >= 0) s = s.replace(',', '.')
  if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN
  return Number(s)
}

export function isIsoDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(s + 'T00:00:00Z')
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/** Excel serial number, Date, 'dd/mm/yyyy' or ISO string -> 'YYYY-MM-DD'. null if blank, undefined if unreadable. */
export function toIsoDate(v) {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v < 1 || v > 110000) return undefined
    return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10)
  }
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? undefined : v.toISOString().slice(0, 10)
  const s = String(v).trim()
  if (isIsoDate(s.slice(0, 10))) return s.slice(0, 10)
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (m) {
    const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
    return isIsoDate(iso) ? iso : undefined
  }
  return undefined
}

/**
 * Which state is allowed at which kind of place. Returns an error code or null.
 * clase: BASE (warehouse / workshop), POZO (well), PENDIENTE (place unknown).
 */
export function checkEstadoUbic(estado, clase) {
  if (estado === 'Instalado' || estado === 'En locación (no instalado)') return clase === 'POZO' ? null : 'estado_requiere_pozo'
  if (estado === 'Disponible') return clase === 'BASE' ? null : 'disponible_requiere_base'
  return null
}

/** States a piece may take when it arrives at a place of the given class (first = default). */
export function estadosDestino(clase) {
  if (clase === 'POZO') return ['En locación (no instalado)', 'Instalado']
  if (clase === 'BASE') return ['Disponible', 'Cuarentena', 'Por verificar', 'En reparación', 'Obsoleto']
  return []
}

/**
 * Validate and normalise one piece. `raw` uses the database field names.
 * Returns { value, errors: [{ field, code }] }.
 */
export function validateItem(raw) {
  const errors = []
  const err = (field, code) => errors.push({ field, code })
  const v = {}

  v.pieza_id = cleanText(raw.pieza_id)
  v.serial = cleanText(raw.serial) || v.pieza_id
  if (!v.pieza_id) v.pieza_id = v.serial
  if (!v.pieza_id) err('pieza_id', 'requerido')
  else if (v.pieza_id.length > 60) err('pieza_id', 'muy_largo')
  if (v.serial.length > 60) err('serial', 'muy_largo')
  v.pieza_key = piezaKey(v.pieza_id)

  v.componente = cleanText(raw.componente)
  if (!v.componente) err('componente', 'requerido')
  else if (v.componente.length > 250) err('componente', 'muy_largo')

  v.estado = cleanText(raw.estado)
  if (!v.estado) err('estado', 'requerido')
  else if (!ESTADOS.includes(v.estado)) err('estado', 'valor_no_permitido')

  for (const f of ['ubicacion', 'categoria', 'tipo']) {
    v[f] = cleanText(raw[f])
    if (!v[f]) err(f, 'requerido')
    else if (v[f].length > 80) err(f, 'muy_largo')
  }

  v.unidad = cleanText(raw.unidad)
  if (!v.unidad) err('unidad', 'requerido')
  else if (!UNIDADES.includes(v.unidad)) err('unidad', 'valor_no_permitido')

  const q = parseNum(raw.cantidad)
  if (q === null) err('cantidad', 'requerido')
  else if (Number.isNaN(q)) err('cantidad', 'no_numero')
  else if (q < 0) err('cantidad', 'negativo')
  else if (q > 1e9) err('cantidad', 'muy_grande')
  else {
    v.cantidad = roundQty(q)
    if (v.unidad === 'Unidad' && !Number.isInteger(v.cantidad)) err('cantidad', 'unidad_entera')
  }

  const c = parseNum(raw.costo_unitario)
  if (c === null) v.costo_unitario = null
  else if (Number.isNaN(c)) err('costo_unitario', 'no_numero')
  else if (c < 0) err('costo_unitario', 'negativo')
  else v.costo_unitario = c

  const r = parseNum(raw.valor_registrado)
  if (r === null) v.valor_registrado = null
  else if (Number.isNaN(r)) err('valor_registrado', 'no_numero')
  else v.valor_registrado = r

  const ps = cleanText(raw.posicion_sello).toUpperCase()
  if (!ps) v.posicion_sello = null
  else if (!SELLOS.includes(ps)) err('posicion_sello', 'valor_no_permitido')
  else v.posicion_sello = ps

  const f = toIsoDate(raw.fecha_ult_mov)
  if (f === undefined) err('fecha_ult_mov', 'fecha_invalida')
  else v.fecha_ult_mov = f

  v.guia_ult = cleanText(raw.guia_ult) || null
  if (v.guia_ult && v.guia_ult.length > 40) err('guia_ult', 'muy_largo')
  v.observaciones = cleanText(raw.observaciones) || null
  if (v.observaciones && v.observaciones.length > 1000) err('observaciones', 'muy_largo')

  return { value: v, errors }
}

/**
 * ID for the part that is split off a piece when only some of its quantity travels.
 * 55501-T2 -> next free 55501-Tn; 700000001 (Unidad) -> 700000001-L1.
 * `takenKeys` is a Set of piezaKey values already in use.
 */
export function nextSplitId(piezaId, unidad, takenKeys) {
  const m = piezaId.match(/^(.*)-([TL])(\d+)$/i)
  const base = m ? m[1] : piezaId
  const letter = m ? m[2].toUpperCase() : (unidad === 'FT' ? 'T' : 'L')
  for (let n = 1; n < 100000; n++) {
    const candidate = `${base}-${letter}${n}`
    if (!takenKeys.has(piezaKey(candidate))) return candidate
  }
  throw new Error('no free split id')
}

export function formatGuiaNumero(estab, pto, n, digitos) {
  return `${estab}-${pto}-${String(n).padStart(Number(digitos) || 7, '0')}`
}

// ---------------------------------------------------------------- Excel mapping

export function normHeader(h) {
  return cleanText(h).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()
}

const HEADER_FIELDS = {
  'SERIAL': 'serial', 'ID PIEZA': 'pieza_id', 'COMPONENTE': 'componente', 'POSICION SELLO': 'posicion_sello',
  'ESTADO': 'estado', 'UBICACION POZO': 'ubicacion', 'UBICACION': 'ubicacion', 'CATEGORIA': 'categoria', 'TIPO': 'tipo',
  'UNIDAD': 'unidad', 'CANTIDAD': 'cantidad', 'COSTO UNITARIO USD': 'costo_unitario',
  'VALOR REGISTRADO 11 USD': 'valor_registrado', 'VALOR REGISTRADO USD': 'valor_registrado',
  'FECHA ULT MOVIMIENTO': 'fecha_ult_mov', 'N GUIA REMISION': 'guia_ult', 'OBSERVACIONES': 'observaciones',
  'FILA ORIGINAL': 'fila_original',
}
// Recomputed by the app, never read from the file.
const HEADER_COMPUTED = new Set(['VALOR BRUTO USD', 'DIF BRUTO REG USD'])
const REQUIRED_FIELDS = ['componente', 'estado', 'ubicacion', 'categoria', 'tipo', 'unidad', 'cantidad']

/**
 * Rows of the inventory sheet (array of arrays, first row = headers) -> pieces.
 * Returns { items, errors: [{ fila, pieza, field, code }], missing: [field], extraHeaders }.
 */
export function mapInventoryRows(aoa) {
  const out = { items: [], errors: [], missing: [], extraHeaders: [] }
  if (!Array.isArray(aoa) || aoa.length === 0) { out.missing = ['pieza_id', ...REQUIRED_FIELDS]; return out }
  const header = aoa[0] || []
  const cols = {}
  const extras = []
  header.forEach((h, i) => {
    const n = normHeader(h)
    if (!n) return
    const field = HEADER_FIELDS[n]
    if (field) { if (!(field in cols)) cols[field] = i }
    else if (!HEADER_COMPUTED.has(n)) extras.push({ i, name: cleanText(h) })
  })
  out.extraHeaders = extras.map(e => e.name)
  if (!('pieza_id' in cols) && !('serial' in cols)) out.missing.push('pieza_id')
  for (const f of REQUIRED_FIELDS) if (!(f in cols)) out.missing.push(f)
  if (out.missing.length) return out

  const seen = new Map()
  for (let r = 1; r < aoa.length; r++) {
    const row = aoa[r] || []
    if (!row.some(c => c !== null && c !== undefined && cleanText(c) !== '')) continue
    const raw = {}
    for (const [field, i] of Object.entries(cols)) raw[field] = row[i]
    const { value, errors } = validateItem(raw)
    const fila = r + 1
    const fo = parseNum(raw.fila_original)
    value.fila_original = Number.isInteger(fo) ? fo : null
    const extra = {}
    for (const e of extras) {
      const c = row[e.i]
      if (c !== null && c !== undefined && c !== '') extra[e.name] = c
    }
    value.extra = Object.keys(extra).length ? extra : null
    value.fila = fila
    for (const e of errors) out.errors.push({ fila, pieza: value.pieza_id, ...e })
    if (value.pieza_key) {
      if (seen.has(value.pieza_key)) out.errors.push({ fila, pieza: value.pieza_id, field: 'pieza_id', code: 'duplicado_en_archivo', ref: seen.get(value.pieza_key) })
      else seen.set(value.pieza_key, fila)
    }
    out.items.push(value)
  }
  return out
}

/** Lists from the CRITERIOS sheet (array of arrays). Wells are every location after the fixed ones. */
export function mapCriterios(aoa) {
  const res = { ubicacion: [], categoria: [], tipo: [] }
  if (!Array.isArray(aoa) || !aoa.length) return res
  const want = { 'LISTA UBICACION POZO': 'ubicacion', 'LISTA CATEGORIA': 'categoria', 'LISTA TIPO': 'tipo' }
  ;(aoa[0] || []).forEach((h, i) => {
    const lista = want[normHeader(h)]
    if (!lista) return
    for (let r = 1; r < aoa.length; r++) {
      const val = cleanText((aoa[r] || [])[i])
      if (val && !res[lista].includes(val)) res[lista].push(val)
    }
  })
  return res
}

/**
 * Class of a place that is not in the catalogue yet (the user can correct it in the import preview):
 * the "unknown" place, anything that looks like a well code (ABCD-012, ABC-C010 (SLIM)), otherwise a warehouse.
 */
export const UBIC_PENDIENTE = 'Por confirmar'
export function guessClase(ubicacion) {
  const u = cleanText(ubicacion).toUpperCase()
  if (u === UBIC_PENDIENTE.toUpperCase()) return 'PENDIENTE'
  return /^[A-Z]{2,6}-[A-Z]?\d{1,4}\b/.test(u) ? 'POZO' : 'BASE'
}

// ---------------------------------------------------------------- Summary (same figures as the RESUMEN sheet)

export function valorBruto(it) {
  return typeof it.costo_unitario === 'number' ? it.cantidad * it.costo_unitario : null
}

export function summarize(items, claseDe) {
  const blank = () => ({ registros: 0, unidades: 0, ft: 0, bruto: 0, registrado: 0, sin_costo: 0 })
  const s = {
    total: blank(), costo_cero: 0, sellos_sin_posicion: 0, ubic_por_confirmar: 0,
    instalado_sin_pozo: 0, en_transito: 0, pozos_con_instalado: 0,
    porEstado: {}, porCategoria: {}, porUbicacion: {},
  }
  const pozos = new Set()
  const add = (g, it) => {
    g.registros++
    if (it.unidad === 'FT') g.ft += it.cantidad; else g.unidades += it.cantidad
    const b = valorBruto(it)
    if (b === null) g.sin_costo++; else g.bruto += b
    if (typeof it.valor_registrado === 'number') g.registrado += it.valor_registrado
  }
  for (const it of items) {
    const clase = claseDe(it.ubicacion)
    add(s.total, it)
    add(s.porEstado[it.estado] ||= blank(), it)
    add(s.porCategoria[it.categoria] ||= blank(), it)
    add(s.porUbicacion[it.ubicacion] ||= blank(), it)
    if (it.costo_unitario === 0) s.costo_cero++
    if (it.tipo === TIPO_SELLO && !it.posicion_sello) s.sellos_sin_posicion++
    if (clase === 'PENDIENTE') s.ubic_por_confirmar++
    if (it.estado === 'Instalado' && clase !== 'POZO') s.instalado_sin_pozo++
    if (it.estado === ESTADO_TRANSITO) s.en_transito++
    if (it.estado === 'Instalado' && clase === 'POZO') pozos.add(it.ubicacion)
  }
  s.pozos_con_instalado = pozos.size
  s.diferencia = s.total.bruto - s.total.registrado
  return s
}
