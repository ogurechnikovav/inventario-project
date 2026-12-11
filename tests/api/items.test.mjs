import test from 'node:test'
import assert from 'node:assert/strict'
import { setup, seed, piece, today, byId } from './helpers.mjs'

test('items: manual entry, edit, move, delete, log', async t => {
  const api = await setup()
  t.after(() => api.close())
  const hoy = today()

  await t.test('meta starts with the fixed places', async () => {
    const r = await api.get('/api/meta')
    assert.equal(r.status, 200)
    assert.deepEqual(r.body.catalogo.ubicacion.map(u => [u.valor, u.clase]), [['Base', 'BASE'], ['Taller', 'BASE'], ['Por confirmar', 'PENDIENTE']])
    assert.equal(r.body.settings.guia_next, '1')
  })

  let items = await seed(api, [piece('P1'), piece('P2'), piece('P3', { estado: 'Instalado', ubicacion: 'POZO-1' }),
    piece('C1-T1', { serial: 'C1', unidad: 'FT', cantidad: 1000.5, costo_unitario: 5, valor_registrado: 5002.5, categoria: 'Cable', tipo: 'Cable X' }),
    piece('N1', { costo_unitario: null, valor_registrado: null })])

  await t.test('import creates the lists and an opening log row per piece', async () => {
    const m = (await api.get('/api/meta')).body.catalogo
    assert.equal(m.ubicacion.find(u => u.valor === 'POZO-1').clase, 'POZO')
    assert.equal(m.ubicacion.find(u => u.valor === 'Patio norte').clase, 'POZO') // class chosen by the user in the preview wins over the guess
    assert.equal(m.ubicacion.find(u => u.valor === 'Bodega 2').clase, 'BASE')
    assert.ok(m.categoria.some(x => x.valor === 'Cable')); assert.ok(m.tipo.some(x => x.valor === 'Cable X'))
    const log = (await api.get('/api/movements')).body
    assert.equal(log.total, 5); assert.ok(log.rows.every(r => r.tipo === 'IMPORT'))
    assert.equal(items.N1.costo_unitario, null); assert.equal(items['C1-T1'].cantidad, 1000.5)
  })

  await t.test('import in "agregar" mode skips pieces that already exist', async () => {
    const r = await api.post('/api/import', { modo: 'agregar', items: [piece('p1'), piece('P9')] })
    assert.equal(r.status, 200); assert.equal(r.body.insertadas, 1); assert.deepEqual(r.body.omitidas, ['p1'])
  })

  await t.test('import rejects the whole file when any row is bad', async () => {
    const r = await api.post('/api/import', { modo: 'agregar', items: [piece('Z1'), piece('Z2', { cantidad: -5 }), piece('z1')] })
    assert.equal(r.status, 422); assert.equal(r.body.error, 'validacion_archivo')
    assert.deepEqual(r.body.detail.map(e => [e.fila, e.code]), [[3, 'negativo'], [4, 'duplicado_en_archivo']])
    assert.equal((await byId(api)).Z1, undefined)
  })

  await t.test('manual entry', async () => {
    const r = await api.post('/api/items', { item: piece('M1', { posicion_sello: 'UT', tipo: 'Pump' }), fecha: hoy, usuario: 'ana', nota: 'ingreso manual' })
    assert.equal(r.status, 201); assert.equal(r.body.item.pieza_id, 'M1'); assert.equal(r.body.item.fecha_ult_mov, hoy)
    const log = (await api.get(`/api/movements?item_id=${r.body.item.id}`)).body.rows
    assert.equal(log.length, 1); assert.equal(log[0].tipo, 'ALTA'); assert.equal(log[0].usuario, 'ana'); assert.equal(log[0].ubic_nueva, 'Base')
  })

  await t.test('manual entry is refused when it would break the inventory', async () => {
    const post = (over, extra = {}) => api.post('/api/items', { item: piece('M2', over), fecha: hoy, ...extra })
    let r = await post({ pieza_id: ' m1 ' }); assert.equal(r.status, 409); assert.equal(r.body.error, 'pieza_duplicada')
    r = await post({ pieza_id: 'М1' }); assert.equal(r.status, 409) // Cyrillic М
    r = await post({ ubicacion: 'Luna' }); assert.deepEqual(r.body.detail, [{ field: 'ubicacion', code: 'no_en_catalogo' }])
    r = await post({ tipo: 'Inventado' }); assert.deepEqual(r.body.detail, [{ field: 'tipo', code: 'no_en_catalogo' }])
    r = await post({ estado: 'Instalado' }); assert.deepEqual(r.body.detail, [{ field: 'estado', code: 'estado_requiere_pozo' }])
    r = await post({ ubicacion: 'POZO-1' }); assert.deepEqual(r.body.detail, [{ field: 'estado', code: 'disponible_requiere_base' }])
    r = await post({ estado: 'En tránsito' }); assert.deepEqual(r.body.detail, [{ field: 'estado', code: 'transito_solo_por_guia' }])
    r = await post({ cantidad: 0.5 }); assert.deepEqual(r.body.detail, [{ field: 'cantidad', code: 'unidad_entera' }])
    r = await post({}, { fecha: '2999-01-01' }); assert.deepEqual(r.body.detail, [{ field: 'fecha', code: 'fecha_futura' }])
    r = await post({}, { fecha: undefined }); assert.deepEqual(r.body.detail, [{ field: 'fecha', code: 'requerido' }])
    assert.equal((await byId(api)).M2, undefined)
  })

  await t.test('edit records what changed and protects against stale data', async () => {
    const p = (await byId(api)).P1
    let r = await api.put(`/api/items/${p.id}`, { rev: p.rev, item: { costo_unitario: 250, observaciones: 'revisado' }, usuario: 'ana' })
    assert.equal(r.status, 200); assert.equal(r.body.item.costo_unitario, 250); assert.equal(r.body.item.rev, p.rev + 1)
    assert.equal(r.body.item.estado, 'Disponible')
    const log = (await api.get(`/api/movements?item_id=${p.id}`)).body.rows[0]
    assert.equal(log.tipo, 'EDICION'); assert.match(log.nota, /costo_unitario: 100 → 250/)
    r = await api.put(`/api/items/${p.id}`, { rev: p.rev, item: { costo_unitario: 1 } })
    assert.equal(r.status, 409); assert.equal(r.body.error, 'conflicto')
    r = await api.put(`/api/items/${p.id}`, { rev: p.rev + 1, item: { estado: 'Obsoleto', ubicacion: 'POZO-1' } })
    assert.equal(r.body.sin_cambios, true) // state and place are not editable here
    r = await api.put(`/api/items/${p.id}`, { rev: p.rev + 1, item: { pieza_id: 'P2' } })
    assert.equal(r.status, 409); assert.equal(r.body.error, 'pieza_duplicada')
    r = await api.put(`/api/items/${p.id}`, { rev: p.rev + 1, item: { cantidad: 'x' } })
    assert.equal(r.status, 422)
    assert.equal((await api.put('/api/items/99999', { rev: 1, item: {} })).status, 404)
  })

  await t.test('manual movement of several pieces', async () => {
    const all = await byId(api)
    const sel = [all.P1, all.P2].map(i => ({ id: i.id, rev: i.rev }))
    let r = await api.post('/api/items/move', { items: sel, estado: 'En reparación', ubicacion: 'Taller', fecha: hoy, guia_ref: '001-001-0000090', nota: 'a taller', usuario: 'ana' })
    assert.equal(r.status, 200); assert.equal(r.body.movidas, 2)
    const after = await byId(api)
    for (const k of ['P1', 'P2']) { assert.equal(after[k].estado, 'En reparación'); assert.equal(after[k].ubicacion, 'Taller'); assert.equal(after[k].guia_ult, '001-001-0000090'); assert.equal(after[k].fecha_ult_mov, hoy) }
    const log = (await api.get(`/api/movements?item_id=${all.P1.id}`)).body.rows[0]
    assert.deepEqual([log.tipo, log.estado_ant, log.estado_nuevo, log.ubic_ant, log.ubic_nueva], ['MOVIMIENTO', 'Disponible', 'En reparación', 'Base', 'Taller'])
    r = await api.post('/api/items/move', { items: sel, estado: 'Disponible', fecha: hoy })
    assert.equal(r.status, 422); assert.deepEqual(r.body.detail.map(d => d.code), ['modificada', 'modificada'])
  })

  await t.test('a movement is all-or-nothing', async () => {
    const all = await byId(api)
    const sel = [all.P9, all.P3].map(i => ({ id: i.id, rev: i.rev }))
    // P9 could go to Disponible/Base but P3 is at a well with estado Instalado -> moving only the place to Base is a contradiction
    let r = await api.post('/api/items/move', { items: sel, ubicacion: 'Taller', fecha: hoy })
    assert.equal(r.status, 422); assert.equal(r.body.error, 'piezas_con_problemas')
    assert.deepEqual(r.body.detail, [{ id: all.P3.id, pieza: 'P3', code: 'estado_requiere_pozo' }])
    assert.equal((await byId(api)).P9.ubicacion, 'Base')
    r = await api.post('/api/items/move', { items: sel, estado: 'En tránsito', fecha: hoy }); assert.equal(r.status, 422)
    r = await api.post('/api/items/move', { items: sel, ubicacion: 'Nowhere', fecha: hoy }); assert.deepEqual(r.body.detail, [{ field: 'ubicacion', code: 'no_en_catalogo' }])
    r = await api.post('/api/items/move', { items: sel, estado: 'Cuarentena', fecha: '2026-02-30' }); assert.deepEqual(r.body.detail, [{ field: 'fecha', code: 'fecha_invalida' }])
    r = await api.post('/api/items/move', { items: [], estado: 'Cuarentena', fecha: hoy }); assert.equal(r.status, 400)
    r = await api.post('/api/items/move', { items: [{ id: all.P9.id, rev: all.P9.rev }], estado: 'Disponible', ubicacion: 'Base', fecha: hoy })
    assert.equal(r.status, 400); assert.equal(r.body.error, 'sin_cambios')
  })

  await t.test('delete needs a reason and stays in the log', async () => {
    const p = (await byId(api)).P9
    let r = await api.del(`/api/items/${p.id}`, { rev: p.rev }); assert.equal(r.status, 422)
    r = await api.del(`/api/items/${p.id}`, { rev: p.rev, motivo: 'cargado por error', usuario: 'ana' }); assert.equal(r.status, 200)
    assert.equal((await byId(api)).P9, undefined)
    const log = (await api.get(`/api/movements?item_id=${p.id}`)).body.rows[0]
    assert.equal(log.tipo, 'BAJA'); assert.equal(log.nota, 'cargado por error'); assert.equal(log.pieza_id, 'P9')
  })

  await t.test('log filters', async () => {
    assert.equal((await api.get('/api/movements?tipo=MOVIMIENTO')).body.total, 2)
    assert.equal((await api.get('/api/movements?q=0000090')).body.total, 2)
    assert.equal((await api.get('/api/movements?q=%25')).body.total, 0) // % is literal, not a wildcard
    assert.equal((await api.get('/api/movements?desde=2999-01-01')).body.total, 0)
    assert.equal((await api.get('/api/movements?limit=2')).body.rows.length, 2)
  })

  await t.test('lists and settings', async () => {
    let r = await api.post('/api/catalogo', { lista: 'ubicacion', valor: 'POZO-9', clase: 'POZO' }); assert.equal(r.status, 201)
    const id = r.body.catalogo.ubicacion.find(u => u.valor === 'POZO-9').id
    r = await api.post('/api/catalogo', { lista: 'ubicacion', valor: 'pozo-9', clase: 'POZO' }); assert.equal(r.status, 409)
    r = await api.post('/api/catalogo', { lista: 'ubicacion', valor: 'X', clase: 'PENDIENTE' }); assert.equal(r.status, 422)
    r = await api.del(`/api/catalogo/${id}`); assert.equal(r.status, 200)
    const base = (await api.get('/api/meta')).body.catalogo.ubicacion.find(u => u.valor === 'Base')
    r = await api.del(`/api/catalogo/${base.id}`); assert.equal(r.status, 409); assert.equal(r.body.error, 'catalogo_en_uso')
    r = await api.put('/api/settings', { settings: { empresa_nombre: 'ACME', guia_next: '73', guia_estab: '1' } })
    assert.equal(r.status, 422); assert.deepEqual(r.body.detail, [{ field: 'guia_estab', code: 'tres_digitos' }])
    assert.equal((await api.get('/api/meta')).body.settings.guia_next, '1')
    r = await api.put('/api/settings', { settings: { empresa_nombre: 'ACME', guia_next: '73' } })
    assert.equal(r.body.settings.guia_next, '73'); assert.equal(r.body.settings.empresa_nombre, 'ACME')
  })

  await t.test('bad requests', async () => {
    assert.equal((await api.get('/api/nope')).status, 404)
    assert.equal((await api.post('/api/items', [])).status, 400)
    assert.equal((await api.post('/api/import', { modo: 'reemplazar', items: [piece('Q1')] })).body.error, 'falta_confirmacion')
  })

  await t.test('export returns everything, replace wipes and reloads', async () => {
    const e = (await api.get('/api/export')).body
    assert.equal(e.items.length, 6); assert.ok(e.movements.length >= 9)
    const r = await api.post('/api/import', { modo: 'reemplazar', confirm: 'REEMPLAZAR', items: [piece('Q1'), piece('Q2')] })
    assert.equal(r.body.insertadas, 2)
    assert.deepEqual(Object.keys(await byId(api)).sort(), ['Q1', 'Q2'])
    assert.equal((await api.get('/api/movements')).body.total, 2)
  })
})
