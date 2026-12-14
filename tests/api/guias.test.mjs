import test from 'node:test'
import assert from 'node:assert/strict'
import { setup, seed, piece, today, byId } from './helpers.mjs'

const cable = (id, qty, over = {}) => piece(id, { serial: id.replace(/-T\d+$/, ''), componente: 'Cable test', unidad: 'FT', cantidad: qty, costo_unitario: 5, valor_registrado: qty * 5, categoria: 'Cable', tipo: 'Cable X', ...over })

test('guias: draft -> issued -> received / annulled', async t => {
  const api = await setup()
  t.after(() => api.close())
  const hoy = today()
  const head = (over = {}) => ({ origen: 'Base', destino: 'POZO-1', fecha_emision: hoy, motivo: 'Traslado a pozo', transp_nombre: 'Transportes SA', transp_placa: 'ABC-1234', ...over })
  const mk = async (lineas, over = {}) => api.post('/api/guias', { guia: head(over), lineas, usuario: 'ana' })

  let it = await seed(api, [piece('P1'), piece('P2'), piece('P3'), piece('P4'), piece('W1', { estado: 'Instalado', ubicacion: 'POZO-1' }),
    piece('U1', { estado: 'Por verificar', ubicacion: 'Por confirmar' }),
    cable('C1-T1', 1000), cable('C1-T2', 500), piece('B1', { componente: 'Bolt', cantidad: 10, costo_unitario: 0, valor_registrado: 0 })])

  await t.test('a draft is refused when the list is inconsistent', async () => {
    let r = await mk([{ item_id: it.P1.id, cantidad: 1 }], { destino: 'Base' })
    assert.deepEqual(r.body.detail, [{ field: 'destino', code: 'igual_origen' }])
    r = await mk([{ item_id: it.P1.id, cantidad: 1 }], { destino: 'Por confirmar' })
    assert.deepEqual(r.body.detail, [{ field: 'destino', code: 'ubicacion_pendiente' }])
    r = await mk([{ item_id: it.P1.id, cantidad: 1 }], { origen: 'Marte' })
    assert.deepEqual(r.body.detail, [{ field: 'origen', code: 'no_en_catalogo' }])
    r = await mk([{ item_id: it.P1.id, cantidad: 1 }], { estado_destino: 'Disponible' })
    assert.deepEqual(r.body.detail, [{ field: 'estado_destino', code: 'estado_no_valido_destino' }])
    r = await mk([{ item_id: it.P1.id, cantidad: 1 }], { fecha_emision: '' })
    assert.deepEqual(r.body.detail, [{ field: 'fecha_emision', code: 'requerido' }])
    r = await mk([])
    assert.deepEqual(r.body.detail, [{ field: 'lineas', code: 'requerido' }])
    r = await mk([{ item_id: it.W1.id, cantidad: 1 }, { item_id: it['C1-T1'].id, cantidad: 1000.5 }, { item_id: it.B1.id, cantidad: 2.5 }, { item_id: it.P1.id, cantidad: 0 }, { item_id: 987654, cantidad: 1 }])
    assert.equal(r.body.error, 'piezas_con_problemas')
    assert.deepEqual(r.body.detail.map(d => d.code), ['no_esta_en_origen', 'cantidad_excede', 'unidad_entera', 'cantidad_invalida', 'no_existe'])
    assert.equal((await api.get('/api/guias')).body.guias.length, 0)
  })

  await t.test('destination typed by hand', async () => {
    const places = async () => (await api.get('/api/meta')).body.catalogo.ubicacion.map(u => `${u.valor}:${u.clase}`)
    const before = await places()
    const line = [{ item_id: it.P4.id, cantidad: 1 }]
    // a new place needs its class; nothing is added while the draft is refused
    let r = await mk(line, { destino: 'POZO-NUEVO-7' })
    assert.deepEqual(r.body.detail, [{ field: 'destino_clase', code: 'requerido' }])
    r = await mk(line, { destino: 'POZO-NUEVO-7', destino_clase: 'PENDIENTE' })
    assert.deepEqual(r.body.detail, [{ field: 'destino_clase', code: 'valor_no_permitido' }])
    r = await mk(line, { destino: 'X'.repeat(81), destino_clase: 'POZO' })
    assert.deepEqual(r.body.detail, [{ field: 'destino', code: 'muy_largo' }])
    r = await mk(line, { destino: 'POZO-NUEVO-7', destino_clase: 'POZO', estado_destino: 'Disponible' })
    assert.deepEqual(r.body.detail, [{ field: 'estado_destino', code: 'estado_no_valido_destino' }])
    r = await mk([{ item_id: it.W1.id, cantidad: 1 }], { destino: 'POZO-NUEVO-7', destino_clase: 'POZO' })
    assert.equal(r.body.error, 'piezas_con_problemas')
    assert.deepEqual(await places(), before)

    // an existing place typed with another spelling is that place, not a new one (the class sent along is ignored)
    r = await mk(line, { destino: '  pozo-1 ', destino_clase: 'BASE', estado_destino: 'Instalado' })
    assert.equal(r.status, 201); assert.equal(r.body.guia.destino, 'POZO-1')
    assert.deepEqual(await places(), before)
    await api.del(`/api/guias/${r.body.guia.id}`, { rev: r.body.guia.rev })
    r = await mk(line, { destino: 'BASE', destino_clase: 'POZO' })
    assert.deepEqual(r.body.detail, [{ field: 'destino', code: 'igual_origen' }])
    r = await mk(line, { destino: 'por confirmar', destino_clase: 'POZO' })
    assert.deepEqual(r.body.detail, [{ field: 'destino', code: 'ubicacion_pendiente' }])
    assert.deepEqual(await places(), before)

    // a new well: saved with the draft, then a full trip to it
    r = await mk(line, { destino: ' POZO-NUEVO-7 ', destino_clase: 'POZO', estado_destino: 'Instalado' })
    assert.equal(r.status, 201); assert.equal(r.body.guia.destino, 'POZO-NUEVO-7')
    assert.deepEqual(await places(), [...before, 'POZO-NUEVO-7:POZO'])
    // editing the draft: change to a new warehouse; the state must now fit a warehouse
    let u = await api.put(`/api/guias/${r.body.guia.id}`, { rev: r.body.guia.rev, guia: head({ destino: 'Bodega Sur', destino_clase: 'BASE', estado_destino: 'Instalado' }), lineas: line })
    assert.deepEqual(u.body.detail, [{ field: 'estado_destino', code: 'estado_no_valido_destino' }])
    u = await api.put(`/api/guias/${r.body.guia.id}`, { rev: r.body.guia.rev, guia: head({ destino: 'Bodega Sur', destino_clase: 'BASE', estado_destino: 'Cuarentena' }), lineas: line })
    assert.equal(u.status, 200); assert.equal(u.body.guia.destino, 'Bodega Sur')
    assert.deepEqual(await places(), [...before, 'Bodega Sur:BASE', 'POZO-NUEVO-7:POZO'])
    u = await api.put(`/api/guias/${r.body.guia.id}`, { rev: u.body.guia.rev, guia: head({ destino: 'pozo-nuevo-7', estado_destino: 'Instalado' }), lineas: line })
    assert.equal(u.body.guia.destino, 'POZO-NUEVO-7')
    const e = await api.post(`/api/guias/${r.body.guia.id}/emitir`, { rev: u.body.guia.rev, numero: '009-009-1' })
    assert.equal(e.status, 200)
    const rc = await api.post(`/api/guias/${r.body.guia.id}/recibir`, { rev: e.body.guia.rev, fecha: hoy })
    assert.equal(rc.status, 200)
    const p4 = (await byId(api)).P4
    assert.deepEqual([p4.estado, p4.ubicacion, p4.guia_ult], ['Instalado', 'POZO-NUEVO-7', '009-009-0000001'])
    // the place is an ordinary catalogue entry now: in use it cannot be removed, the unused one can
    const cat = (await api.get('/api/meta')).body.catalogo.ubicacion
    assert.equal((await api.del(`/api/catalogo/${cat.find(x => x.valor === 'POZO-NUEVO-7').id}`)).body.error, 'catalogo_en_uso')
    assert.equal((await api.del(`/api/catalogo/${cat.find(x => x.valor === 'Bodega Sur').id}`)).status, 200)
    // bring the piece back so the following tests start from the same stock
    assert.equal((await api.post('/api/items/move', { items: [{ id: p4.id, rev: p4.rev }], estado: 'Disponible', ubicacion: 'Base', fecha: hoy })).status, 200)
    it = await byId(api)
  })

  let g1
  await t.test('create and edit a draft; nothing moves yet', async () => {
    let r = await mk([{ item_id: it.P1.id, cantidad: 1 }, { item_id: it['C1-T1'].id, cantidad: 298.14 }, { item_id: it.B1.id, cantidad: 4 }], { motivo: '' })
    assert.equal(r.status, 201); g1 = r.body
    assert.equal(g1.guia.status, 'BORRADOR'); assert.equal(g1.guia.numero, null); assert.equal(g1.lineas.length, 3)
    r = await api.put(`/api/guias/${g1.guia.id}`, { rev: g1.guia.rev, guia: head({ motivo: '', observaciones: 'frágil' }), lineas: [{ item_id: it.P1.id, cantidad: 1 }, { item_id: it.P2.id, cantidad: 1 }, { item_id: it['C1-T1'].id, cantidad: 298.14 }, { item_id: it.B1.id, cantidad: 4 }] })
    assert.equal(r.status, 200); assert.deepEqual(r.body.lineas.map(l => l.pieza_id), ['P1', 'P2', 'C1-T1', 'B1'])
    assert.equal((await api.put(`/api/guias/${g1.guia.id}`, { rev: g1.guia.rev, guia: head(), lineas: [{ item_id: it.P1.id, cantidad: 1 }] })).body.error, 'conflicto')
    g1 = r.body
    const now = await byId(api)
    assert.equal(now.P1.estado, 'Disponible'); assert.equal(now['C1-T1'].cantidad, 1000); assert.equal(now.P1.rev, it.P1.rev)
    assert.equal((await api.del(`/api/items/${it.P1.id}`, { rev: it.P1.rev, motivo: 'x' })).body.error, 'pieza_en_borrador')
  })

  await t.test('issue needs the mandatory fields', async () => {
    const r = await api.post(`/api/guias/${g1.guia.id}/emitir`, { rev: g1.guia.rev })
    assert.equal(r.status, 422); assert.deepEqual(r.body.detail, [{ field: 'motivo', code: 'requerido' }])
    const u = await api.put(`/api/guias/${g1.guia.id}`, { rev: g1.guia.rev, guia: head({ estado_destino: 'En locación (no instalado)' }), lineas: g1.lineas.map(l => ({ item_id: l.item_id, cantidad: l.cantidad })) })
    assert.equal(u.status, 200); g1 = u.body
  })

  await t.test('issue: number assigned, whole pieces leave, partial quantities are split off', async () => {
    const r = await api.post(`/api/guias/${g1.guia.id}/emitir`, { rev: g1.guia.rev, usuario: 'ana' })
    assert.equal(r.status, 200); g1 = r.body
    assert.equal(g1.guia.status, 'EMITIDA'); assert.equal(g1.guia.numero, '001-001-0000001')
    assert.equal((await api.get('/api/meta')).body.settings.guia_next, '2')
    assert.deepEqual(g1.lineas.map(l => l.pieza_id), ['P1', 'P2', 'C1-T3', 'B1-L1'])
    const now = await byId(api)
    for (const k of ['P1', 'P2', 'C1-T3', 'B1-L1']) { assert.equal(now[k].estado, 'En tránsito'); assert.equal(now[k].ubicacion, 'Base'); assert.equal(now[k].guia_abierta_num, '001-001-0000001'); assert.equal(now[k].guia_ult, '001-001-0000001') }
    assert.equal(now['C1-T1'].cantidad, 701.86); assert.equal(now['C1-T3'].cantidad, 298.14); assert.equal(now['C1-T3'].serial, 'C1')
    assert.equal(now['C1-T1'].estado, 'Disponible'); assert.equal(now['C1-T1'].guia_abierta_id, null)
    assert.ok(Math.abs(now['C1-T3'].valor_registrado - 1490.7) < 1e-6); assert.ok(Math.abs(now['C1-T1'].valor_registrado + now['C1-T3'].valor_registrado - 5000) < 1e-6)
    assert.equal(now.B1.cantidad, 6); assert.equal(now['B1-L1'].cantidad, 4); assert.equal(now['B1-L1'].costo_unitario, 0)
    const log = (await api.get('/api/movements?q=001-001-0000001')).body.rows
    assert.deepEqual(log.map(m => m.tipo).sort(), ['DIVISION', 'DIVISION', 'GUIA_EMITIDA', 'GUIA_EMITIDA', 'GUIA_EMITIDA', 'GUIA_EMITIDA'])
    assert.ok(log.every(m => Number.isInteger(m.item_id)))
    it = now
  })

  await t.test('a piece in transit is locked', async () => {
    const p = it.P1
    assert.equal((await api.post('/api/items/move', { items: [{ id: p.id, rev: p.rev }], estado: 'Cuarentena', fecha: hoy })).body.detail[0].code, 'pieza_en_transito')
    assert.equal((await api.put(`/api/items/${p.id}`, { rev: p.rev, item: { costo_unitario: 1 } })).body.error, 'pieza_en_transito')
    assert.equal((await api.del(`/api/items/${p.id}`, { rev: p.rev, motivo: 'x' })).body.error, 'pieza_en_transito')
    assert.equal((await mk([{ item_id: p.id, cantidad: 1 }])).body.detail[0].code, 'pieza_en_transito')
    assert.equal((await api.put(`/api/guias/${g1.guia.id}`, { rev: g1.guia.rev, guia: head(), lineas: [{ item_id: it.P3.id, cantidad: 1 }] })).body.error, 'estado_guia')
    assert.equal((await api.del(`/api/guias/${g1.guia.id}`, { rev: g1.guia.rev })).body.error, 'estado_guia')
    assert.equal((await api.post('/api/import', { modo: 'reemplazar', confirm: 'REEMPLAZAR', items: [piece('Q1')] })).body.error, 'hay_guias_emitidas')
  })

  await t.test('reception is validated', async () => {
    const rec = d => api.post(`/api/guias/${g1.guia.id}/recibir`, { rev: g1.guia.rev, ...d })
    assert.deepEqual((await rec({ fecha: '2020-01-01' })).body.detail, [{ field: 'fecha', code: 'fecha_anterior_emision' }])
    assert.deepEqual((await rec({ fecha: hoy, estado: 'Disponible' })).body.detail, [{ field: 'estado', code: 'estado_no_valido_destino' }])
    assert.equal((await api.post(`/api/guias/${g1.guia.id}/recibir`, { rev: g1.guia.rev - 1, fecha: hoy })).body.error, 'conflicto')
  })

  await t.test('reception: pieces arrive at the destination', async () => {
    const r = await api.post(`/api/guias/${g1.guia.id}/recibir`, { rev: g1.guia.rev, fecha: hoy, estado: 'Instalado', nota: 'conforme', usuario: 'luis' })
    assert.equal(r.status, 200); assert.equal(r.body.guia.status, 'RECIBIDA'); assert.equal(r.body.guia.fecha_recepcion, hoy)
    const now = await byId(api)
    for (const k of ['P1', 'P2', 'C1-T3', 'B1-L1']) { assert.equal(now[k].estado, 'Instalado'); assert.equal(now[k].ubicacion, 'POZO-1'); assert.equal(now[k].guia_abierta_id, null); assert.equal(now[k].guia_ult, '001-001-0000001') }
    const log = (await api.get(`/api/movements?item_id=${now.P1.id}`)).body.rows[0]
    assert.deepEqual([log.tipo, log.estado_ant, log.estado_nuevo, log.ubic_ant, log.ubic_nueva, log.usuario], ['GUIA_RECIBIDA', 'En tránsito', 'Instalado', 'Base', 'POZO-1', 'luis'])
    assert.equal((await api.post(`/api/guias/${g1.guia.id}/recibir`, { rev: r.body.guia.rev, fecha: hoy })).body.error, 'estado_guia')
    assert.equal((await api.post(`/api/guias/${g1.guia.id}/anular`, { rev: r.body.guia.rev, motivo: 'x' })).body.error, 'estado_guia')
    it = now
  })

  await t.test('return trip from the well with a manual number', async () => {
    let r = await mk([{ item_id: it.P1.id, cantidad: 1 }], { origen: 'POZO-1', destino: 'Taller', motivo: 'Retorno' })
    assert.equal(r.status, 201)
    const bad = await api.post(`/api/guias/${r.body.guia.id}/emitir`, { rev: r.body.guia.rev, numero: '90' })
    assert.deepEqual(bad.body.detail, [{ field: 'numero', code: 'formato_numero' }])
    assert.equal((await api.post(`/api/guias/${r.body.guia.id}/emitir`, { rev: r.body.guia.rev, numero: '001-001-1' })).body.error, 'numero_duplicado')
    r = await api.post(`/api/guias/${r.body.guia.id}/emitir`, { rev: r.body.guia.rev, numero: '001-001-90' })
    assert.equal(r.body.guia.numero, '001-001-0000090')
    assert.equal((await api.get('/api/meta')).body.settings.guia_next, '91')
    r = await api.post(`/api/guias/${r.body.guia.id}/recibir`, { rev: r.body.guia.rev, fecha: hoy, estado: 'En reparación' })
    assert.equal(r.status, 200)
    const p = (await byId(api)).P1
    assert.deepEqual([p.estado, p.ubicacion], ['En reparación', 'Taller'])
  })

  await t.test('two drafts with the same piece: only the first can be issued', async () => {
    it = await byId(api)
    const a = await mk([{ item_id: it.P3.id, cantidad: 1 }]), b = await mk([{ item_id: it.P3.id, cantidad: 1 }, { item_id: it.P4.id, cantidad: 1 }], { destino: 'POZO-2' })
    const ea = await api.post(`/api/guias/${a.body.guia.id}/emitir`, { rev: a.body.guia.rev })
    assert.equal(ea.body.guia.numero, '001-001-0000091')
    const eb = await api.post(`/api/guias/${b.body.guia.id}/emitir`, { rev: b.body.guia.rev })
    assert.equal(eb.status, 422); assert.deepEqual(eb.body.detail, [{ id: it.P3.id, pieza: 'P3', code: 'pieza_en_transito' }])
    const now = await byId(api)
    assert.equal(now.P4.estado, 'Disponible'); assert.equal((await api.get('/api/meta')).body.settings.guia_next, '92')
    assert.equal((await api.del(`/api/guias/${b.body.guia.id}`, { rev: b.body.guia.rev })).status, 200)

    // annul: the piece is exactly as before, the number stays used
    assert.equal((await api.post(`/api/guias/${a.body.guia.id}/anular`, { rev: ea.body.guia.rev })).status, 422)
    const an = await api.post(`/api/guias/${a.body.guia.id}/anular`, { rev: ea.body.guia.rev, motivo: 'error de destino', usuario: 'ana' })
    assert.equal(an.body.guia.status, 'ANULADA'); assert.equal(an.body.guia.numero, '001-001-0000091')
    const p3 = (await byId(api)).P3
    assert.deepEqual([p3.estado, p3.ubicacion, p3.guia_abierta_id, p3.guia_ult, p3.fecha_ult_mov], ['Disponible', 'Base', null, it.P3.guia_ult, it.P3.fecha_ult_mov])
  })

  await t.test('annulling a guide with a split puts the quantity back', async () => {
    it = await byId(api)
    const before = it['C1-T2']
    let r = await mk([{ item_id: before.id, cantidad: 120.5 }])
    r = await api.post(`/api/guias/${r.body.guia.id}/emitir`, { rev: r.body.guia.rev })
    assert.equal(r.body.guia.numero, '001-001-0000092'); assert.equal(r.body.lineas[0].pieza_id, 'C1-T4')
    let now = await byId(api)
    assert.equal(now['C1-T2'].cantidad, 379.5); assert.equal(now['C1-T4'].cantidad, 120.5)
    r = await api.post(`/api/guias/${r.body.guia.id}/anular`, { rev: r.body.guia.rev, motivo: 'no salió' })
    assert.equal(r.status, 200)
    now = await byId(api)
    assert.equal(now['C1-T4'], undefined)
    assert.deepEqual([now['C1-T2'].cantidad, now['C1-T2'].valor_registrado, now['C1-T2'].estado, now['C1-T2'].guia_ult, now['C1-T2'].fecha_ult_mov],
      [500, 2500, 'Disponible', before.guia_ult, before.fecha_ult_mov])
    // the ID of the annulled split is never handed out again
    r = await mk([{ item_id: before.id, cantidad: 10 }])
    r = await api.post(`/api/guias/${r.body.guia.id}/emitir`, { rev: r.body.guia.rev })
    assert.equal(r.body.lineas[0].pieza_id, 'C1-T5')
  })

  await t.test('totals are conserved through every operation', async () => {
    const all = Object.values(await byId(api))
    const sum = (f, pred) => all.filter(pred).reduce((s, i) => s + i[f], 0)
    assert.ok(Math.abs(sum('cantidad', i => i.serial === 'C1') - 1500) < 1e-6)
    assert.ok(Math.abs(sum('valor_registrado', i => i.serial === 'C1') - 7500) < 1e-6)
    assert.equal(sum('cantidad', i => i.serial === 'B1'), 10)
    assert.equal(new Set(all.map(i => i.pieza_id)).size, all.length)
    const list = (await api.get('/api/guias')).body.guias
    assert.deepEqual(list.map(g => [g.numero, g.status]).reverse(), [['009-009-0000001', 'RECIBIDA'], ['001-001-0000001', 'RECIBIDA'], ['001-001-0000090', 'RECIBIDA'], ['001-001-0000091', 'ANULADA'], ['001-001-0000092', 'ANULADA'], ['001-001-0000093', 'EMITIDA']])
  })
})
