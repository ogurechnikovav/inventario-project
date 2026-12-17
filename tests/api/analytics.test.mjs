// The log keeps the cost and the classification of the piece at the moment of every operation,
// and the analytics computed from it always agree with the stock itself.
import test from 'node:test'
import assert from 'node:assert/strict'
import { setup, seed, piece, today, byId } from './helpers.mjs'
import * as A from '../../public/static/shared/analytics.js'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`)

test('analytics: the log values every operation and adds up to the stock', async t => {
  const api = await setup()
  t.after(() => api.close())
  const hoy = today()
  const log = async () => (await api.get('/api/analytics/movements')).body.rows
  const stock = async () => A.totals((await api.get('/api/items')).body.items).bruto
  const agree = async () => near(A.movementReport(await log()).total_log, await stock())
  const head = (over = {}) => ({ origen: 'Base', destino: 'POZO-2', fecha_emision: hoy, motivo: 'Traslado', transp_nombre: 'Transportes SA', transp_placa: 'ABC-1234', ...over })

  let it = await seed(api, [piece('P1'), piece('P2'), piece('N1', { costo_unitario: null, valor_registrado: null }),
    piece('C1-T1', { serial: 'C1', componente: 'Cable test', unidad: 'FT', cantidad: 1000, costo_unitario: 5, valor_registrado: 5000, categoria: 'Cable', tipo: 'Cable X' })])

  await t.test('opening rows carry cost, category and type; unknown cost stays unknown', async () => {
    const rows = await log()
    assert.equal(rows.length, 4)
    assert.deepEqual(rows.map(r => [r.pieza_id, r.tipo, r.costo_unitario, r.categoria, r.tipo_pieza]), [
      ['P1', 'IMPORT', 100, 'Equipo Fondo', 'Pump'], ['P2', 'IMPORT', 100, 'Equipo Fondo', 'Pump'], ['N1', 'IMPORT', null, 'Equipo Fondo', 'Pump'], ['C1-T1', 'IMPORT', 5, 'Cable', 'Cable X']])
    assert.ok(!('nota' in rows[0]) && !('usuario' in rows[0])) // compact: free text is not sent
    near(await stock(), 5200); await agree()
  })

  await t.test('manual entry, price edit and manual movement', async () => {
    let r = await api.post('/api/items', { item: piece('A1', { cantidad: 2, costo_unitario: 250, valor_registrado: 500 }), fecha: hoy })
    assert.equal(r.status, 201)
    r = await api.put(`/api/items/${it.N1.id}`, { rev: it.N1.rev, item: { costo_unitario: 10 } })
    assert.equal(r.status, 200)
    r = await api.post('/api/items/move', { items: [{ id: it.P1.id, rev: it.P1.rev }], estado: 'Instalado', ubicacion: 'POZO-1', fecha: hoy })
    assert.equal(r.status, 200)
    const rows = await log()
    assert.deepEqual(rows.slice(4).map(r => [r.pieza_id, r.tipo, r.costo_unitario, r.cant_nueva]), [['A1', 'ALTA', 250, 2], ['N1', 'EDICION', 10, 1], ['P1', 'MOVIMIENTO', 100, 1]])
    await agree()
    it = await byId(api)
  })

  await t.test('guide with a partial quantity: split, dispatch and reception are valued', async () => {
    let r = await api.post('/api/guias', { guia: head(), lineas: [{ item_id: it.P2.id, cantidad: 1 }, { item_id: it['C1-T1'].id, cantidad: 300 }] })
    assert.equal(r.status, 201)
    r = await api.post(`/api/guias/${r.body.guia.id}/emitir`, { rev: r.body.guia.rev })
    assert.equal(r.status, 200)
    await agree() // while the cable is split between two pieces the total is unchanged
    r = await api.post(`/api/guias/${r.body.guia.id}/recibir`, { rev: r.body.guia.rev, fecha: hoy, estado: 'En locación (no instalado)' })
    assert.equal(r.status, 200)
    const rows = (await log()).slice(7)
    assert.deepEqual(rows.map(r => [r.pieza_id, r.tipo, r.cant_nueva, r.costo_unitario, r.categoria, r.tipo_pieza]), [
      ['P2', 'GUIA_EMITIDA', 1, 100, 'Equipo Fondo', 'Pump'],
      ['C1-T1', 'DIVISION', 700, 5, 'Cable', 'Cable X'], ['C1-T2', 'GUIA_EMITIDA', 300, 5, 'Cable', 'Cable X'],
      ['P2', 'GUIA_RECIBIDA', 1, 100, 'Equipo Fondo', 'Pump'], ['C1-T2', 'GUIA_RECIBIDA', 300, 5, 'Cable', 'Cable X']])
    await agree()
    it = await byId(api)
  })

  await t.test('annulled guide: the split part returns and the totals still agree', async () => {
    let r = await api.post('/api/guias', { guia: head(), lineas: [{ item_id: it['C1-T1'].id, cantidad: 100 }] })
    r = await api.post(`/api/guias/${r.body.guia.id}/emitir`, { rev: r.body.guia.rev })
    assert.equal(r.status, 200)
    r = await api.post(`/api/guias/${r.body.guia.id}/anular`, { rev: r.body.guia.rev, motivo: 'error' })
    assert.equal(r.status, 200)
    const rows = (await log()).slice(12)
    assert.deepEqual(rows.map(r => [r.pieza_id, r.tipo, r.cant_nueva, r.costo_unitario, r.ubic_nueva]), [
      ['C1-T1', 'DIVISION', 600, 5, 'Base'], ['C1-T3', 'GUIA_EMITIDA', 100, 5, 'Base'], ['C1-T3', 'GUIA_ANULADA', 0, 5, null], ['C1-T1', 'GUIA_ANULADA', 700, 5, 'Base']])
    await agree()
    it = await byId(api)
    assert.equal(it['C1-T1'].cantidad, 700); assert.ok(!it['C1-T3'])
  })

  await t.test('a later price change does not rewrite what earlier operations were worth; deletion is valued', async () => {
    let r = await api.put(`/api/items/${it.P1.id}`, { rev: it.P1.rev, item: { costo_unitario: 400, categoria: 'Cable', tipo: 'Cable X' } })
    assert.equal(r.status, 200)
    r = await api.del(`/api/items/${it.P2.id}`, { rev: it.P2.rev, motivo: 'chatarra' })
    assert.equal(r.status, 200)
    const rows = await log()
    const p1 = rows.filter(r => r.pieza_id === 'P1')
    assert.deepEqual(p1.map(r => [r.tipo, r.costo_unitario, r.categoria, r.tipo_pieza]), [
      ['IMPORT', 100, 'Equipo Fondo', 'Pump'], ['MOVIMIENTO', 100, 'Equipo Fondo', 'Pump'], ['EDICION', 400, 'Cable', 'Cable X']])
    const baja = rows[rows.length - 1]
    assert.deepEqual([baja.tipo, baja.pieza_id, baja.cant_ant, baja.cant_nueva, baja.ubic_nueva, baja.costo_unitario], ['BAJA', 'P2', 1, null, null, 100])
  })

  await t.test('report: flows explain the change of value, movements are valued at the cost of the day', async () => {
    const rep = A.movementReport(await log())
    // P1 400 + N1 10 + A1 500 + C1-T1 700 × 5 + C1-T2 300 × 5
    near(await stock(), 5910); near(rep.total_log, 5910); near(rep.fin, 5910); assert.equal(rep.inicio, 0)
    assert.deepEqual(rep.flujos, { inicial: 5200, altas: 500, bajas: 100, ajustes: 310 })
    assert.equal(rep.sin_precio, 1)
    assert.deepEqual(rep.traslados, { registros: 3, unidades: 2, ft: 300, valor: 1700 })
    assert.deepEqual(rep.rutas.map(r => [r.origen, r.destino, r.registros, r.valor]), [['Base', 'POZO-2', 2, 1600], ['Base', 'POZO-1', 1, 100]])
    assert.deepEqual(rep.porLugar.map(l => [l.lugar, l.entra, l.sale, l.saldo]), [['Base', 0, 1700, -1700], ['POZO-2', 1600, 0, 1600], ['POZO-1', 100, 0, 100]])
    assert.deepEqual(rep.porTipo.map(x => [x.tipo, x.registros]), [['IMPORT', 4], ['ALTA', 1], ['EDICION', 2], ['MOVIMIENTO', 1], ['DIVISION', 2], ['GUIA_EMITIDA', 3], ['GUIA_RECIBIDA', 2], ['GUIA_ANULADA', 2], ['BAJA', 1]])
    // everything happened today: a period that starts tomorrow has it all as the opening value
    const later = A.movementReport(await log(), { desde: A.addDays(hoy, 1) })
    assert.equal(later.registros, 0); near(later.inicio, 5910); near(later.fin, 5910)
  })

  await t.test('the full export carries the same columns', async () => {
    const m = (await api.get('/api/export')).body.movements
    assert.ok(m.every(r => 'costo_unitario' in r && 'categoria' in r && 'tipo_pieza' in r))
    assert.equal(m.filter(r => r.categoria === null).length, 0)
  })
})
