// Request helpers shared by the route modules.
import * as R from '../public/static/shared/rules.js'
import { ApiError, guard, chunk } from './db.js'

export async function body(c) {
  let b
  try { b = await c.req.json() } catch { throw new ApiError(400, 'json_invalido') }
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new ApiError(400, 'json_invalido')
  return b
}
export const usr = b => R.cleanText(b.usuario).slice(0, 60) || null
export const maxFecha = () => new Date(Date.now() + 86400000).toISOString().slice(0, 10)
export function intParam(c, name = 'id') {
  const n = Number(c.req.param(name))
  if (!Number.isInteger(n) || n < 1) throw new ApiError(404, 'no_encontrado')
  return n
}
export function checkFecha(v, field, errors) {
  if (!R.isIsoDate(v)) { errors.push({ field, code: 'fecha_invalida' }); return false }
  if (v > maxFecha()) { errors.push({ field, code: 'fecha_futura' }); return false }
  return true
}
/** Guard: every listed piece still has the revision we read and is not held by an issued guide. */
export function guardItems(db, list) {
  return chunk(list, 500).map(part => guard(db,
    `(SELECT COUNT(*) FROM items i JOIN json_each(?) j ON i.id = json_extract(j.value,'$.id') AND i.rev = json_extract(j.value,'$.rev') WHERE i.guia_abierta_id IS NULL) = ?`,
    JSON.stringify(part), part.length))
}
