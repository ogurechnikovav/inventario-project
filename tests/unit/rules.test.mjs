import test from 'node:test'
import assert from 'node:assert/strict'
import * as R from '../../public/static/shared/rules.js'

test('piezaKey ignores case, spaces and Cyrillic look-alikes', () => {
  assert.equal(R.piezaKey(' a9900 00001 '), 'A990000001')
  assert.equal(R.piezaKey('А990000001'), 'A990000001') // Cyrillic А
  assert.equal(R.piezaKey('55501-t2'), '55501-T2')
  assert.notEqual(R.piezaKey('55501-T1'), R.piezaKey('55501-T2'))
})

test('parseNum', () => {
  assert.equal(R.parseNum('1.234,56'), 1234.56)
  assert.equal(R.parseNum('1,234.56'), 1234.56)
  assert.equal(R.parseNum('298,14'), 298.14)
  assert.equal(R.parseNum(' 12 '), 12)
  assert.equal(R.parseNum(''), null)
  assert.equal(R.parseNum(null), null)
  assert.ok(Number.isNaN(R.parseNum('12a')))
  assert.ok(Number.isNaN(R.parseNum('1e5')))
})

test('dates', () => {
  assert.equal(R.toIsoDate(46367), '2026-12-11') // Excel serial used in the workbook
  assert.equal(R.toIsoDate('11/12/2026'), '2026-12-11')
  assert.equal(R.toIsoDate('2026-12-11T00:00:00'), '2026-12-11')
  assert.equal(R.toIsoDate(''), null)
  assert.equal(R.toIsoDate('31/02/2026'), undefined)
  assert.equal(R.toIsoDate('pronto'), undefined)
  assert.ok(R.isIsoDate('2028-02-29'))
  assert.ok(!R.isIsoDate('2026-02-29'))
  assert.ok(!R.isIsoDate('2026-2-9'))
})

test('estado / place rules', () => {
  assert.equal(R.checkEstadoUbic('Instalado', 'POZO'), null)
  assert.equal(R.checkEstadoUbic('Instalado', 'BASE'), 'estado_requiere_pozo')
  assert.equal(R.checkEstadoUbic('En locación (no instalado)', 'PENDIENTE'), 'estado_requiere_pozo')
  assert.equal(R.checkEstadoUbic('Disponible', 'BASE'), null)
  assert.equal(R.checkEstadoUbic('Disponible', 'POZO'), 'disponible_requiere_base')
  assert.equal(R.checkEstadoUbic('Cuarentena', 'PENDIENTE'), null)
  for (const clase of ['BASE', 'POZO']) for (const e of R.estadosDestino(clase)) assert.equal(R.checkEstadoUbic(e, clase), null)
  assert.deepEqual(R.estadosDestino('PENDIENTE'), [])
})

const ok = { pieza_id: 'X1', componente: 'Pump', estado: 'Disponible', ubicacion: 'Base', categoria: 'Equipo Fondo', tipo: 'Pump', unidad: 'Unidad', cantidad: 1 }

test('validateItem accepts a good piece and normalises it', () => {
  const { value, errors } = R.validateItem({ ...ok, pieza_id: ' x1 ', componente: 'ESP   A\n406', costo_unitario: '', posicion_sello: 'ut', cantidad: '2' })
  assert.deepEqual(errors, [])
  assert.equal(value.pieza_id, 'x1'); assert.equal(value.pieza_key, 'X1'); assert.equal(value.serial, 'x1')
  assert.equal(value.componente, 'ESP A 406'); assert.equal(value.costo_unitario, null)
  assert.equal(value.posicion_sello, 'UT'); assert.equal(value.cantidad, 2)
})

test('validateItem: zero cost is kept distinct from no cost', () => {
  assert.equal(R.validateItem({ ...ok, costo_unitario: 0 }).value.costo_unitario, 0)
  assert.equal(R.validateItem({ ...ok, costo_unitario: null }).value.costo_unitario, null)
})

test('validateItem rejects bad input', () => {
  const codes = raw => R.validateItem(raw).errors.map(e => `${e.field}:${e.code}`)
  assert.deepEqual(codes({ ...ok, pieza_id: '', serial: '' }), ['pieza_id:requerido'])
  assert.deepEqual(codes({ ...ok, estado: 'Roto' }), ['estado:valor_no_permitido'])
  assert.deepEqual(codes({ ...ok, unidad: 'kg' }), ['unidad:valor_no_permitido'])
  assert.deepEqual(codes({ ...ok, cantidad: -1 }), ['cantidad:negativo'])
  assert.deepEqual(codes({ ...ok, cantidad: 'x' }), ['cantidad:no_numero'])
  assert.deepEqual(codes({ ...ok, cantidad: null }), ['cantidad:requerido'])
  assert.deepEqual(codes({ ...ok, cantidad: 1.5 }), ['cantidad:unidad_entera'])
  assert.deepEqual(codes({ ...ok, unidad: 'FT', cantidad: 1.5 }), [])
  assert.deepEqual(codes({ ...ok, costo_unitario: -3 }), ['costo_unitario:negativo'])
  assert.deepEqual(codes({ ...ok, posicion_sello: 'XX' }), ['posicion_sello:valor_no_permitido'])
  assert.deepEqual(codes({ ...ok, fecha_ult_mov: 'ayer' }), ['fecha_ult_mov:fecha_invalida'])
})

test('nextSplitId follows the -T / -L convention of the workbook', () => {
  const taken = new Set(['55501-T1', '55501-T2', '55501-T3', '700000001'].map(R.piezaKey))
  assert.equal(R.nextSplitId('55501-T2', 'FT', taken), '55501-T4')
  assert.equal(R.nextSplitId('55502', 'FT', taken), '55502-T1')
  assert.equal(R.nextSplitId('700000001', 'Unidad', taken), '700000001-L1')
  assert.equal(R.nextSplitId('CAPILAR-L1', 'FT', new Set(['CAPILAR-L1', 'CAPILAR-L2'])), 'CAPILAR-L3')
})

test('formatGuiaNumero', () => {
  assert.equal(R.formatGuiaNumero('001', '001', 90, 7), '001-001-0000090')
  assert.equal(R.formatGuiaNumero('001', '002', 5, 9), '001-002-000000005')
})

const HDR = ['SERIAL', 'ID PIEZA', 'COMPONENTE', 'POSICIÓN SELLO', 'ESTADO', 'UBICACIÓN / POZO', 'CATEGORÍA', 'TIPO', 'UNIDAD', 'CANTIDAD', 'COSTO UNITARIO USD', 'VALOR BRUTO USD', 'VALOR REGISTRADO 11 USD', 'DIF. BRUTO - REG. USD', 'FECHA ÚLT. MOVIMIENTO', 'Nº GUÍA REMISIÓN', 'OBSERVACIONES', 'FILA ORIGINAL', '11-12 · Conciliación']

test('mapInventoryRows maps the workbook layout', () => {
  const aoa = [HDR,
    ['S1', 'S1', 'Pump A', null, 'Disponible', 'Base', 'Equipo Fondo', 'Pump', 'Unidad', 1, 100, 100, 90, 10, 46367, null, 'nota', 2, 'Conciliado'],
    ['C9', 'C9-T1', 'Cable', null, 'Cuarentena', 'Por confirmar', 'Cable', 'Cable AWG #4 CAP 3/8"', 'FT', 2308.5, null, '', null, '', null, null, null, 3, null],
    [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
  ]
  const m = R.mapInventoryRows(aoa)
  assert.deepEqual(m.missing, []); assert.deepEqual(m.errors, []); assert.equal(m.items.length, 2)
  assert.equal(m.items[0].fecha_ult_mov, '2026-12-11'); assert.equal(m.items[0].valor_registrado, 90)
  assert.deepEqual(m.items[0].extra, { '11-12 · Conciliación': 'Conciliado' })
  assert.equal(m.items[0].fila_original, 2)
  assert.equal(m.items[1].pieza_id, 'C9-T1'); assert.equal(m.items[1].serial, 'C9')
  assert.equal(m.items[1].costo_unitario, null); assert.equal(m.items[1].extra, null)
  assert.deepEqual(m.extraHeaders, ['11-12 · Conciliación'])
})

test('mapInventoryRows reports problems with the sheet row number', () => {
  const row = (id, extra = {}) => { const r = [id, id, 'Pump', null, 'Disponible', 'Base', 'Equipo Fondo', 'Pump', 'Unidad', 1, 1, 1, 1, 0, null, null, null, 1, null]; Object.assign(r, extra); return r }
  const m = R.mapInventoryRows([HDR, row('A1'), row('a1'), row('B2', { 9: 'muchos' })])
  assert.deepEqual(m.errors.map(e => [e.fila, e.field, e.code]), [[3, 'pieza_id', 'duplicado_en_archivo'], [4, 'cantidad', 'no_numero']])
  assert.deepEqual(R.mapInventoryRows([['SERIAL', 'COMPONENTE']]).missing, ['estado', 'ubicacion', 'categoria', 'tipo', 'unidad', 'cantidad'])
  assert.ok(R.mapInventoryRows([]).missing.length > 0)
})

test('mapCriterios and guessClase', () => {
  const c = R.mapCriterios([['CRITERIO', 'REGLA', null, 'LISTA ESTADO', 'LISTA UBICACIÓN / POZO', 'LISTA CATEGORÍA', 'LISTA TIPO'],
    ['x', 'y', null, 'Disponible', 'Base', 'Cable', 'Pump'], ['x', 'y', null, 'Instalado', 'POZO-A12', null, 'Intake']])
  assert.deepEqual(c, { ubicacion: ['Base', 'POZO-A12'], categoria: ['Cable'], tipo: ['Pump', 'Intake'] })
  assert.equal(R.guessClase('Base'), 'BASE'); assert.equal(R.guessClase('taller'), 'BASE')
  assert.equal(R.guessClase('Por confirmar'), 'PENDIENTE'); assert.equal(R.guessClase('POZO-A12'), 'POZO')
  assert.equal(R.guessClase('ABCD-012'), 'POZO'); assert.equal(R.guessClase('abc-c010 (slim)'), 'POZO')
  assert.equal(R.guessClase('Zona franca - bodega 2'), 'BASE'); assert.equal(R.guessClase('Bodega-Norte'), 'BASE')
})

test('summarize reproduces the RESUMEN indicators', () => {
  const items = [
    { estado: 'Disponible', ubicacion: 'Base', categoria: 'A', tipo: 'Pump', unidad: 'Unidad', cantidad: 2, costo_unitario: 10, valor_registrado: 15, posicion_sello: null },
    { estado: 'Instalado', ubicacion: 'POZO-1', categoria: 'A', tipo: 'Motor Protector', unidad: 'Unidad', cantidad: 1, costo_unitario: 0, valor_registrado: 0, posicion_sello: null },
    { estado: 'Instalado', ubicacion: 'Base', categoria: 'B', tipo: 'Motor Protector', unidad: 'Unidad', cantidad: 1, costo_unitario: null, valor_registrado: null, posicion_sello: 'UT' },
    { estado: 'Cuarentena', ubicacion: 'Por confirmar', categoria: 'B', tipo: 'Cable', unidad: 'FT', cantidad: 100.5, costo_unitario: 2, valor_registrado: 201, posicion_sello: null },
  ]
  const s = R.summarize(items, R.guessClase)
  assert.deepEqual(s.total, { registros: 4, unidades: 4, ft: 100.5, bruto: 221, registrado: 216, sin_costo: 1 })
  assert.equal(s.diferencia, 5); assert.equal(s.costo_cero, 1); assert.equal(s.sellos_sin_posicion, 1)
  assert.equal(s.ubic_por_confirmar, 1); assert.equal(s.instalado_sin_pozo, 1); assert.equal(s.pozos_con_instalado, 1)
  assert.equal(s.porEstado['Instalado'].registros, 2); assert.equal(s.porUbicacion['Base'].unidades, 3)
})
