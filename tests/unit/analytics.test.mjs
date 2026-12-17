import test from 'node:test'
import assert from 'node:assert/strict'
import * as A from '../../public/static/shared/analytics.js'

const it = (over = {}) => ({ unidad: 'Unidad', cantidad: 1, costo_unitario: 100, valor_registrado: 90, componente: 'Pump', categoria: 'Fondo', fecha_ult_mov: null, ...over })
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`)

test('groupValue: totals, shares, unknown cost is not a zero', () => {
  const items = [it({ categoria: 'A', cantidad: 2 }), it({ categoria: 'B', unidad: 'FT', cantidad: 10.5, costo_unitario: 4 }), it({ categoria: 'B', costo_unitario: null, valor_registrado: null }), it({ categoria: 'C', costo_unitario: 0 })]
  const g = A.groupValue(items, x => x.categoria)
  assert.deepEqual(g.rows.map(r => r.key), ['A', 'B', 'C'])
  assert.deepEqual(g.rows.map(r => [r.registros, r.unidades, r.ft, r.bruto, r.sin_costo]), [[1, 2, 0, 200, 0], [2, 1, 10.5, 42, 1], [1, 1, 0, 0, 0]])
  near(g.total.bruto, 242); assert.equal(g.total.sin_costo, 1); assert.equal(g.total.registros, 4); near(g.total.registrado, 270)
  near(g.rows[0].share + g.rows[1].share + g.rows[2].share, 1)
  assert.deepEqual(A.totals(items), g.total)
  assert.deepEqual(A.groupValue([], x => x.categoria), { rows: [], total: A.totals([]) })
  assert.equal(A.groupValue([it({ costo_unitario: null })], () => 'x').rows[0].share, 0) // nothing priced: no division by zero
})

test('abc: A reaches 80 %, B 95 %, worthless and unpriced groups', () => {
  // values 50, 30, 10, 5, 4, 1, 0 (total 100) + one name with no cost at all
  const vals = { n50: 50, n30: 30, n10: 10, n5: 5, n4: 4, n1: 1, n0: 0 }
  const items = Object.entries(vals).map(([k, v]) => it({ componente: k, costo_unitario: v }))
  items.push(it({ componente: 'unknown', costo_unitario: null }), it({ componente: 'n50', costo_unitario: null })) // n50 is partly priced: it stays
  const r = A.abc(items, x => x.componente)
  assert.deepEqual(r.rows.map(x => `${x.key}:${x.clase}`), ['n50:A', 'n30:A', 'n10:B', 'n5:B', 'n4:C', 'n1:C', 'n0:C'])
  assert.deepEqual(r.resumen, { A: { n: 2, bruto: 80 }, B: { n: 2, bruto: 15 }, C: { n: 3, bruto: 5 } })
  assert.equal(r.sin_precio, 1)
  near(r.rows[1].cum, 0.8); near(r.rows[6].cum, 1)
  // one group holding almost everything is still class A, and so is the one that crosses the limit
  const big = A.abc([it({ componente: 'x', costo_unitario: 79 }), it({ componente: 'y', costo_unitario: 20 }), it({ componente: 'z', costo_unitario: 1 })], x => x.componente)
  assert.deepEqual(big.rows.map(x => x.clase), ['A', 'A', 'C'])
  assert.deepEqual(A.abc([it({ costo_unitario: 0 })], x => x.componente).rows.map(x => x.clase), ['C'])
  assert.deepEqual(A.abc([], x => x.componente).rows, [])
})

test('dates and age bands', () => {
  assert.equal(A.addDays('2026-03-01', -1), '2026-02-28'); assert.equal(A.addDays('2024-02-28', 2), '2024-03-01'); assert.equal(A.addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(A.daysBetween('2026-01-01', '2026-12-17'), 350)
  const hoy = '2026-12-17'
  const items = [['2026-12-17', 1], ['2026-11-17', 2], ['2026-11-16', 4], ['2026-09-18', 8], ['2026-09-17', 16], ['2025-12-17', 32], ['2025-12-16', 64], ['2027-01-05', 128], [null, 256], ['garbage', 512]]
    .map(([f, c]) => it({ fecha_ult_mov: f, costo_unitario: c }))
  const { rows, total } = A.aging(items, hoy)
  assert.deepEqual(rows.map(r => [r.desde, r.hasta]), [[0, 30], [31, 90], [91, 180], [181, 365], [366, null], [null, null]])
  //                                      0..30: today, 30 days, future   31..90: 31, 90   91..180: 91   181..365: 365   >365: 366   no date
  assert.deepEqual(rows.map(r => r.bruto), [1 + 2 + 128, 4 + 8, 16, 32, 64, 256 + 512])
  assert.equal(rows[5].sin_fecha, true); assert.equal(rows[5].registros, 2)
  near(rows.reduce((s, r) => s + r.share, 0), 1); near(total.bruto, 1023)
})

// A small log with everything that can happen to a piece. id order = order of writing; fecha is the business date.
let n = 0
const row = (tipo, item_id, fecha, o = {}) => ({ id: ++n, tipo, item_id, fecha, unidad: 'Unidad', estado_ant: null, estado_nuevo: null, ubic_ant: null, ubic_nueva: null, cant_ant: null, cant_nueva: null, costo_unitario: 100, ...o })
const at = (place, q, o = {}) => ({ ubic_ant: place, ubic_nueva: place, cant_ant: q, cant_nueva: q, ...o })
const LOG = [
  row('IMPORT', 1, '2026-01-10', { ubic_nueva: 'Base', cant_nueva: 1 }),                                          // +100
  row('IMPORT', 2, '2026-01-10', { ubic_nueva: 'Base', cant_nueva: 1000, costo_unitario: 5, unidad: 'FT' }),      // +5000
  row('IMPORT', 3, '2026-01-10', { ubic_nueva: 'Base', cant_nueva: 3, costo_unitario: null }),                    // cost unknown
  row('ALTA', 4, '2026-02-03', { ubic_nueva: 'Taller', cant_nueva: 2, costo_unitario: 250 }),                     // +500
  row('MOVIMIENTO', 1, '2026-02-05', { ubic_ant: 'Base', ubic_nueva: 'POZO-1', cant_ant: 1, cant_nueva: 1 }),     // moved 100
  row('EDICION', 3, '2026-02-20', at('Base', 3, { costo_unitario: 10 })),                                         // price set: +30
  row('DIVISION', 2, '2026-03-01', at('Base', 1000, { cant_nueva: 700, costo_unitario: 5, unidad: 'FT' })),       // -1500
  row('GUIA_EMITIDA', 5, '2026-03-01', { ubic_ant: 'Base', ubic_nueva: 'Base', cant_nueva: 300, costo_unitario: 5, unidad: 'FT' }), // +1500
  row('GUIA_RECIBIDA', 5, '2026-03-04', { ubic_ant: 'Base', ubic_nueva: 'POZO-1', cant_ant: 300, cant_nueva: 300, costo_unitario: 5, unidad: 'FT' }), // moved 1500
  row('GUIA_EMITIDA', 4, '2026-03-10', at('Taller', 2, { costo_unitario: 250 })),
  row('GUIA_ANULADA', 4, '2026-03-11', at('Taller', 2, { costo_unitario: 250 })),
  row('EDICION', 4, '2026-03-12', at('Taller', 2, { cant_nueva: 1, costo_unitario: 300 })),                        // 500 -> 300: -200
  row('BAJA', 1, '2026-04-02', { ubic_ant: 'POZO-1', cant_ant: 1 }),                                               // -100
  row('MOVIMIENTO', 5, '2026-04-03', { ubic_ant: 'POZO-1', ubic_nueva: 'Base', cant_ant: 300, cant_nueva: 300, costo_unitario: 5, unidad: 'FT' }), // back: 1500
  row('MOVIMIENTO', 4, '2026-01-20', at('Taller', 1, { costo_unitario: 300, estado_ant: 'Disponible', estado_nuevo: 'Cuarentena' })), // back-dated, state only
]
// stock now: #2 700 FT × 5 = 3500, #3 3 × 10 = 30, #4 1 × 300 = 300, #5 300 FT × 5 = 1500 -> 5330

test('ledger: value of every piece after every row, deltas add up to the stock', () => {
  const led = A.ledger([...LOG].reverse()) // input order does not matter
  assert.deepEqual(led.map(r => r.id), LOG.map(r => r.id))
  assert.deepEqual(led.map(r => r.delta), [100, 5000, 0, 500, 0, 30, -1500, 1500, 0, 0, 0, -200, -100, 0, 0])
  assert.deepEqual(led.filter(r => !r.existe).map(r => r.tipo), ['BAJA'])
  assert.deepEqual(led.filter(r => r.sin_precio).map(r => r.id), [3])
  near(led.reduce((s, r) => s + r.delta, 0), 5330)
  // a split piece that returns into the piece it was taken from disappears; the parent grows back
  const merge = A.ledger([
    { id: 1, tipo: 'IMPORT', item_id: 9, fecha: '2026-01-01', ubic_nueva: 'Base', cant_nueva: 10, costo_unitario: 7 },
    { id: 2, tipo: 'DIVISION', item_id: 9, fecha: '2026-01-02', ubic_ant: 'Base', ubic_nueva: 'Base', cant_ant: 10, cant_nueva: 6, costo_unitario: 7 },
    { id: 3, tipo: 'GUIA_EMITIDA', item_id: 10, fecha: '2026-01-02', ubic_ant: 'Base', ubic_nueva: 'Base', cant_ant: null, cant_nueva: 4, costo_unitario: 7 },
    { id: 4, tipo: 'GUIA_ANULADA', item_id: 10, fecha: '2026-01-03', ubic_ant: 'Base', ubic_nueva: null, cant_ant: 4, cant_nueva: 0, costo_unitario: 7 },
    { id: 5, tipo: 'GUIA_ANULADA', item_id: 9, fecha: '2026-01-03', ubic_ant: 'Base', ubic_nueva: 'Base', cant_ant: 6, cant_nueva: 10, costo_unitario: 7 },
  ])
  assert.deepEqual(merge.map(r => r.delta), [70, -28, 28, -28, 28])
  assert.equal(merge[3].existe, false)
})

test('movementReport: whole log', () => {
  const r = A.movementReport(LOG)
  assert.equal(r.registros, 15); assert.equal(r.inicio, 0); assert.equal(r.sin_precio, 1)
  assert.deepEqual(r.flujos, { inicial: 5100, altas: 500, bajas: 100, ajustes: -170 })
  near(r.fin, 5330); near(r.total_log, 5330)
  assert.deepEqual(r.traslados, { registros: 3, unidades: 1, ft: 600, valor: 3100 })
  assert.deepEqual(r.rutas, [
    { origen: 'Base', destino: 'POZO-1', registros: 2, unidades: 1, ft: 300, valor: 1600 },
    { origen: 'POZO-1', destino: 'Base', registros: 1, unidades: 0, ft: 300, valor: 1500 },
  ])
  assert.deepEqual(r.porLugar, [
    { lugar: 'Base', entra_n: 1, entra: 1500, sale_n: 2, sale: 1600, saldo: -100 },
    { lugar: 'POZO-1', entra_n: 2, entra: 1600, sale_n: 1, sale: 1500, saldo: 100 },
  ])
  assert.deepEqual(r.porMes.map(m => [m.mes, m.registros, m.inicial, m.altas, m.bajas, m.ajustes, m.traslado, m.fin]), [
    ['2026-01', 4, 5100, 0, 0, 0, 0, 5100],
    ['2026-02', 3, 0, 500, 0, 30, 100, 5630],
    ['2026-03', 6, 0, 0, 0, -200, 1500, 5430],
    ['2026-04', 2, 0, 0, 100, 0, 1500, 5330],
  ])
  assert.deepEqual(r.porTipo.map(x => [x.tipo, x.registros, x.piezas, x.valor]), [
    ['IMPORT', 3, 3, 5100], ['ALTA', 1, 1, 500], ['EDICION', 2, 2, 330], ['MOVIMIENTO', 3, 3, 1900], ['DIVISION', 1, 1, 3500],
    ['GUIA_EMITIDA', 2, 2, 2000], ['GUIA_RECIBIDA', 1, 1, 1500], ['GUIA_ANULADA', 1, 1, 500], ['BAJA', 1, 1, 100],
  ])
})

test('movementReport: a period takes what happened before it as the opening value', () => {
  const r = A.movementReport(LOG, { desde: '2026-02-01', hasta: '2026-03-31' })
  assert.equal(r.registros, 9)
  near(r.inicio, 5100)
  assert.deepEqual(r.flujos, { inicial: 0, altas: 500, bajas: 0, ajustes: -170 })
  near(r.fin, 5430); near(r.total_log, 5330)
  assert.deepEqual(r.porMes.map(m => [m.mes, m.fin]), [['2026-02', 5630], ['2026-03', 5430]])
  assert.deepEqual(r.traslados, { registros: 2, unidades: 1, ft: 300, valor: 1600 })
  // open ends, and the two halves of the log join exactly
  const a = A.movementReport(LOG, { hasta: '2026-02-28' }), b = A.movementReport(LOG, { desde: '2026-03-01' })
  near(a.fin, b.inicio); near(b.fin, 5330); assert.equal(a.registros + b.registros, 15)
  // nothing in range
  const none = A.movementReport(LOG, { desde: '2030-01-01' })
  assert.equal(none.registros, 0); near(none.inicio, 5330); near(none.fin, 5330); assert.deepEqual(none.porMes, [])
  assert.deepEqual(A.movementReport([]).flujos, { inicial: 0, altas: 0, bajas: 0, ajustes: 0 })
})

test('buckets: days, weeks from Monday, months', () => {
  assert.equal(A.bucketStart('2026-01-10', 'dia'), '2026-01-10')
  assert.equal(A.bucketStart('2026-01-10', 'semana'), '2026-01-05')   // Saturday -> Monday
  assert.equal(A.bucketStart('2026-01-05', 'semana'), '2026-01-05')   // Monday stays
  assert.equal(A.bucketStart('2026-01-04', 'semana'), '2025-12-29')   // Sunday belongs to the week before
  assert.equal(A.bucketStart('2026-03-31', 'mes'), '2026-03-01')
  assert.equal(A.bucketNext('2026-12-01', 'mes'), '2027-01-01'); assert.equal(A.bucketNext('2026-01-01', 'mes'), '2026-02-01')
  assert.equal(A.bucketNext('2026-12-28', 'semana'), '2027-01-04'); assert.equal(A.bucketNext('2024-02-28', 'dia'), '2024-02-29')
  assert.equal(A.autoPaso('2026-01-01', '2026-02-14'), 'dia'); assert.equal(A.autoPaso('2026-01-01', '2026-02-15'), 'semana')
  assert.equal(A.autoPaso('2026-01-01', '2027-02-04'), 'semana'); assert.equal(A.autoPaso('2026-01-01', '2027-02-05'), 'mes')
})

test('timeSeries: months agree with the report, no gaps, ends clipped to the data', () => {
  const s = A.timeSeries(LOG, { paso: 'mes' })
  assert.equal(s.paso, 'mes'); assert.equal(s.inicio, 0); assert.equal(s.recortado, false)
  assert.deepEqual(s.buckets.map(b => [b.key, b.desde, b.hasta]), [
    ['2026-01-01', '2026-01-10', '2026-01-31'], ['2026-02-01', '2026-02-01', '2026-02-28'], ['2026-03-01', '2026-03-01', '2026-03-31'], ['2026-04-01', '2026-04-01', '2026-04-03']])
  const rep = A.movementReport(LOG)
  assert.deepEqual(s.buckets.map(b => [b.registros, b.inicial, b.altas, b.bajas, b.ajustes, b.traslado, b.fin]), rep.porMes.map(m => [m.registros, m.inicial, m.altas, m.bajas, m.ajustes, m.traslado, m.fin]))
  assert.deepEqual(s.buckets.map(b => b.traslado_n), [0, 1, 1, 1])
  assert.deepEqual(s.buckets[2].ops, { DIVISION: 1, GUIA_EMITIDA: 2, GUIA_RECIBIDA: 1, GUIA_ANULADA: 1, EDICION: 1 })
  assert.deepEqual(s.buckets[0].ops, { IMPORT: 3, MOVIMIENTO: 1 })
})

test('timeSeries: automatic step, weeks without gaps, period and open end', () => {
  const w = A.timeSeries(LOG)                      // 10 Jan .. 3 Apr = 84 days -> weeks
  assert.equal(w.paso, 'semana'); assert.equal(w.buckets.length, 13)
  assert.deepEqual([w.buckets[0].key, w.buckets[0].desde, w.buckets[0].hasta], ['2026-01-05', '2026-01-10', '2026-01-11'])
  assert.deepEqual([w.buckets[12].key, w.buckets[12].desde, w.buckets[12].hasta], ['2026-03-30', '2026-03-30', '2026-04-03'])
  for (let i = 1; i < w.buckets.length; i++) assert.equal(w.buckets[i].desde, A.addDays(w.buckets[i - 1].hasta, 1))
  near(w.buckets.reduce((s, b) => s + b.delta, 0), 5330); near(w.buckets[12].fin, 5330)
  assert.equal(w.buckets.reduce((s, b) => s + b.registros, 0), 15)
  assert.equal(w.buckets.filter(b => b.registros === 0).length, 5)   // empty weeks are kept, with the value carried over
  near(w.buckets[3].fin, w.buckets[2].fin)

  const p = A.timeSeries(LOG, { desde: '2026-02-01', hasta: '2026-03-31', paso: 'mes' })
  near(p.inicio, 5100)
  assert.deepEqual(p.buckets.map(b => [b.desde, b.hasta, b.fin]), [['2026-02-01', '2026-02-28', 5630], ['2026-03-01', '2026-03-31', 5430]])
  const d = A.timeSeries(LOG, { desde: '2026-03-01', hasta: '2026-03-12' })
  assert.equal(d.paso, 'dia'); assert.equal(d.buckets.length, 12); near(d.inicio, 5630)
  assert.deepEqual(d.buckets.filter(b => b.registros).map(b => [b.desde, b.delta, b.traslado]), [['2026-03-01', 0, 0], ['2026-03-04', 0, 1500], ['2026-03-10', 0, 0], ['2026-03-11', 0, 0], ['2026-03-12', -200, 0]])

  // no end given: the axis runs on to today with the value unchanged
  const h = A.timeSeries(LOG, { paso: 'mes', hoy: '2026-06-15' })
  assert.deepEqual(h.buckets.map(b => b.key.slice(0, 7)), ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'])
  assert.equal(h.buckets[5].hasta, '2026-06-15'); near(h.buckets[5].fin, 5330)
  assert.equal(A.timeSeries(LOG, { paso: 'mes', hoy: '2026-02-01' }).buckets.length, 4)   // a "today" before the last row changes nothing
  // nothing in the period: flat line at the opening value
  const e = A.timeSeries(LOG, { desde: '2030-01-01', hoy: '2030-01-10' })
  near(e.inicio, 5330); assert.equal(e.buckets.length, 10); assert.ok(e.buckets.every(b => b.registros === 0 && b.fin === 5330))
  assert.deepEqual(A.timeSeries([]), { paso: 'dia', inicio: 0, buckets: [], recortado: false })
  assert.deepEqual(A.timeSeries([], { paso: 'mes', hoy: '2026-01-01' }).buckets, [])
})

test('timeSeries: too many columns make the step coarser; a very long axis is cut', () => {
  assert.equal(A.timeSeries(LOG, { paso: 'dia', hoy: '2026-05-09' }).buckets.length, 120)          // exactly the limit: kept
  const c = A.timeSeries(LOG, { paso: 'dia', hoy: '2026-05-10' })
  assert.equal(c.paso, 'semana'); assert.equal(c.buckets.length, 18)
  assert.equal(A.timeSeries(LOG, { paso: 'dia', hoy: '2036-01-01' }).paso, 'mes')
  const old = [{ id: 1, tipo: 'IMPORT', item_id: 1, fecha: '1950-03-15', ubic_nueva: 'Base', cant_nueva: 1, costo_unitario: 40 }, ...LOG.map(r => ({ ...r, id: r.id + 1, item_id: r.item_id + 10 }))]
  const cut = A.timeSeries(old, { hasta: '2026-04-30' })
  assert.equal(cut.paso, 'mes'); assert.equal(cut.recortado, true); assert.equal(cut.buckets.length, 600)
  assert.equal(cut.buckets[0].key, '1976-05-01'); near(cut.inicio, 40); near(cut.buckets[599].fin, 5370)
})

test('niceTicks: round steps, zero included, whole numbers for counts', () => {
  assert.deepEqual(A.niceTicks(0, 5330).ticks, [0, 2000, 4000, 6000])
  assert.deepEqual(A.niceTicks(-1500, 5100).ticks, [-2000, 0, 2000, 4000, 6000])
  assert.deepEqual(A.niceTicks(0, 5472904.3).ticks, [0, 2000000, 4000000, 6000000])
  assert.deepEqual(A.niceTicks(0, 0.07).ticks, [0, 0.02, 0.04, 0.06, 0.08])
  assert.deepEqual(A.niceTicks(0, 3, 4, true).ticks, [0, 1, 2, 3])
  assert.deepEqual(A.niceTicks(0, 1, 4, true).ticks, [0, 1])
  assert.deepEqual(A.niceTicks(0, 11, 4, true).ticks, [0, 5, 10, 15])
  assert.deepEqual(A.niceTicks(0, 850, 4, true).ticks, [0, 500, 1000])
  assert.deepEqual(A.niceTicks(0, 0).ticks, [0, 0.25, 0.5, 0.75, 1])              // nothing to show: still a valid axis
  assert.deepEqual(A.niceTicks(0, 0, 4, true).ticks, [0, 1])
  assert.deepEqual(A.niceTicks(NaN, Infinity).ticks, [0, 0.25, 0.5, 0.75, 1])
  for (const [lo, hi] of [[0, 1e-9], [0, 123456789], [-7, -2], [3, 3], [0.1, 0.3]]) {
    const s = A.niceTicks(lo, hi)
    assert.ok(s.min <= lo && s.max >= hi && s.ticks.length >= 2 && s.ticks.length <= 8 && s.ticks.every(Number.isFinite), `${lo}..${hi}: ${s.ticks}`)
  }
})
