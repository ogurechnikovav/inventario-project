import { S, reload, go } from '../state.js'
import { api, ApiErr } from '../api.js'
import { t } from '../i18n.js'
import { h, fill, sel, field, modal, toast, toastErr, formError, once, errBox, fmtNum, fmtQty, fmtMoney, todayLocal } from '../ui.js'
import * as R from '../shared/rules.js'

export async function settings() {
  await reload()
  return h('div', null, h('h1', null, t('nav.ajustes')), excelCard(), companyCard(), listsCard())
}

// ---------------------------------------------------------------- company and numbering

function companyCard() {
  const s = S.settings
  const inp = (k, attrs = {}) => h('input', { value: s[k] ?? '', ...attrs })
  const F = {
    empresa_nombre: field(t('f.empresa_nombre'), inp('empresa_nombre', { maxlength: 200 })),
    empresa_ruc: field(t('f.empresa_ruc'), inp('empresa_ruc', { maxlength: 20 })),
    empresa_direccion: field(t('f.empresa_direccion'), inp('empresa_direccion', { maxlength: 200 }), 'wide'),
    guia_estab: field(t('f.guia_estab'), inp('guia_estab', { maxlength: 3, inputmode: 'numeric' })),
    guia_pto: field(t('f.guia_pto'), inp('guia_pto', { maxlength: 3, inputmode: 'numeric' })),
    guia_next: field(t('f.guia_next'), inp('guia_next', { maxlength: 9, inputmode: 'numeric' })),
    guia_digitos: field(t('f.guia_digitos'), inp('guia_digitos', { maxlength: 1, inputmode: 'numeric' })),
  }
  const box = h('div')
  const save = once(async () => {
    try {
      const r = await api.put('/api/settings', { settings: Object.fromEntries(Object.entries(F).map(([k, f]) => [k, f.ctl.value])) })
      S.settings = r.settings; formError({ code: 'validacion', detail: [] }, F, box); toast(t('set.saved'), 'ok')
    } catch (e) { formError(e, F, box) }
  })
  return h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, t('set.company')), h('div', { class: 'small mut', style: 'margin-bottom:10px' }, t('set.company.hint')),
    h('div', { class: 'form' }, Object.values(F)), box, h('div', { class: 'row end', style: 'margin-top:10px' }, h('button', { class: 'pri', onclick: save }, t('save'))))
}

// ---------------------------------------------------------------- lists

function listsCard() {
  const col = lista => {
    const isU = lista === 'ubicacion'
    const valor = h('input', { maxlength: 80, class: 'grow', placeholder: t('set.list.new'), 'aria-label': t('set.list.new') })
    const clase = isU ? sel([['POZO', t('clase.POZO')], ['BASE', t('clase.BASE')]], 'POZO', { 'aria-label': t('f.clase') }) : null
    const add = once(async () => {
      try { await api.post('/api/catalogo', { lista, valor: valor.value, clase: clase ? clase.value : undefined }); S.rerender() } catch (e) { toastErr(e) }
    })
    const del = once(async x => {
      try { await api.del(`/api/catalogo/${x.id}`); S.rerender() } catch (e) { toastErr(e) }
    })
    valor.addEventListener('keydown', e => { if (e.key === 'Enter') add() })
    return h('div', { class: 'grow', style: 'min-width:260px' }, h('h3', null, `${t('f.' + lista)} (${S.catalogo[lista].length})`),
      h('div', { class: 'row', style: 'margin-bottom:6px' }, valor, clase, h('button', { onclick: add }, '+')),
      h('div', { class: 'pick', style: 'max-height:260px' }, S.catalogo[lista].map(x => h('div', { class: 'row', style: 'cursor:default' },
        h('span', { class: 'grow' }, x.valor), x.clase ? h('span', { class: 'badge' }, t('clase.' + x.clase)) : null,
        x.clase === 'PENDIENTE' ? null : h('button', { class: 'link', title: t('set.list.del'), 'aria-label': `${t('set.list.del')}: ${x.valor}`, onclick: () => del(x) }, '✕')))))
  }
  return h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, t('set.lists')), h('div', { class: 'small mut', style: 'margin-bottom:6px' }, t('set.lists.hint')),
    h('div', { class: 'row', style: 'align-items:flex-start' }, col('ubicacion'), col('categoria'), col('tipo')))
}

// ---------------------------------------------------------------- Excel

let xlsxLoading = null
function loadXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX)
  xlsxLoading ||= new Promise((res, rej) => {
    const s = document.createElement('script')
    s.src = new URL('../vendor/xlsx.full.min.js', import.meta.url).href // next to the interface files, same versioned address
    s.onload = () => res(window.XLSX)
    s.onerror = () => { xlsxLoading = null; rej(new ApiErr(0, 'red')) }
    document.head.append(s)
  })
  return xlsxLoading
}

function excelCard() {
  const file = h('input', { type: 'file', accept: '.xlsx,.xlsm,.xls', 'aria-label': t('imp.choose'), onchange: async e => {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    try { await importFile(f) } catch (err) { if (!err.code) console.error(err); modal({ title: t('imp.title'), size: 'sm', body: errBox(err.code ? err : { code: 'archivo_ilegible' }), actions: [{ label: t('close'), fn: c => c() }] }) }
  } })
  return h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Excel'),
    h('div', { class: 'row', style: 'align-items:flex-start' },
      h('div', { class: 'grow' }, h('h3', { style: 'margin-top:0' }, t('imp.title')), h('div', { class: 'small mut', style: 'margin-bottom:8px' }, t('imp.hint')), file),
      h('div', { class: 'grow' }, h('h3', { style: 'margin-top:0' }, t('exp.title')), h('div', { class: 'small mut', style: 'margin-bottom:8px' }, t('exp.hint')),
        h('button', { onclick: once(async () => { try { await exportXlsx() } catch (e) { if (!e.code) console.error(e); toastErr(e) } }) }, t('exp.button')))))
}

const SEND = ['pieza_id', 'serial', 'componente', 'posicion_sello', 'estado', 'ubicacion', 'categoria', 'tipo', 'unidad', 'cantidad', 'costo_unitario', 'valor_registrado', 'fecha_ult_mov', 'guia_ult', 'observaciones', 'fila_original', 'extra', 'fila']

async function importFile(f) {
  if (f.size > 20 * 1024 * 1024) throw new ApiErr(0, 'archivo_grande')
  const XLSX = await loadXlsx()
  let wb
  try { wb = XLSX.read(await f.arrayBuffer()) } catch { throw new ApiErr(0, 'archivo_ilegible') }
  const rowsOf = name => XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null })
  // the sheet called INVENTARIO FINAL, otherwise the first sheet that has the required columns
  const names = [...wb.SheetNames].sort((a, b) => (R.normHeader(b) === 'INVENTARIO FINAL') - (R.normHeader(a) === 'INVENTARIO FINAL'))
  let hoja = null, m = null
  for (const n of names) { const mm = R.mapInventoryRows(rowsOf(n)); if (!mm.missing.length) { hoja = n; m = mm; break } m ||= mm; hoja ||= n }
  if (m.missing.length) throw new ApiErr(0, 'faltan_columnas', m.missing)
  if (!m.items.length) throw new ApiErr(0, 'sin_filas')
  const critName = wb.SheetNames.find(n => R.normHeader(n) === 'CRITERIOS')
  const crit = critName ? R.mapCriterios(rowsOf(critName)) : { ubicacion: [], categoria: [], tipo: [] }

  const known = new Set(S.catalogo.ubicacion.map(u => u.valor))
  const nuevos = [...new Set([...crit.ubicacion, ...m.items.map(i => i.ubicacion)])].filter(u => u && !known.has(u) && R.guessClase(u) !== 'PENDIENTE')
  const clases = Object.fromEntries(nuevos.map(u => [u, R.guessClase(u)]))
  const have = new Set(S.items.map(i => R.piezaKey(i.pieza_id)))
  const repetidas = m.items.filter(i => have.has(i.pieza_key)).length

  const sumBox = h('div')
  const drawSum = () => {
    const s = R.summarize(m.items, u => S.clases.get(u) ?? clases[u] ?? R.guessClase(u))
    const kpi = (l, v) => h('div', { class: 'kpi' }, h('div', { class: 'v' }, v), h('div', { class: 'l' }, l))
    fill(sumBox, h('div', { class: 'kpis' }, kpi(t('k.registros'), fmtNum(s.total.registros)), kpi(t('col.unidades'), fmtQty(s.total.unidades)), kpi(t('col.ft'), fmtQty(s.total.ft)),
      kpi(t('k.bruto'), fmtMoney(s.total.bruto)), kpi(t('k.registrado'), fmtMoney(s.total.registrado)), kpi(t('k.sin_costo'), fmtNum(s.total.sin_costo)), kpi(t('k.contradiccion'), fmtNum(s.instalado_sin_pozo))))
  }
  drawSum()

  const modo = { v: 'agregar' }
  const confirm = h('input', { type: 'checkbox' })
  const confirmRow = h('label', { class: 'row msg bad', style: 'display:none' }, confirm, h('span', { class: 'grow' }, t('imp.replace.confirm', { n: S.items.length })))
  const radio = (v, label) => h('label', { class: 'row' }, h('input', { type: 'radio', name: 'modo', checked: modo.v === v, onchange: () => { modo.v = v; confirmRow.style.display = v === 'reemplazar' ? '' : 'none' } }), label)
  const box = h('div')
  const body = h('div', null,
    h('p', null, t('imp.file', { f: f.name, h: hoja })), sumBox, h('div', { class: 'small mut' }, t('imp.compare')),
    m.extraHeaders.length ? h('div', { class: 'small mut' }, t('imp.extra', { n: m.extraHeaders.length })) : null,
    m.errors.length ? errBox({ code: 'validacion_archivo', detail: m.errors }) : null,
    nuevos.length ? h('div', null, h('h3', null, t('imp.places', { n: nuevos.length })), h('div', { class: 'small mut' }, t('imp.places.hint')),
      h('div', { class: 'pick', style: 'max-height:180px' }, nuevos.map(u => h('div', { class: 'row', style: 'cursor:default' }, h('span', { class: 'grow' }, u),
        sel([['POZO', t('clase.POZO')], ['BASE', t('clase.BASE')]], clases[u], { 'aria-label': u, onchange: e => { clases[u] = e.target.value; drawSum() } }))))) : null,
    S.items.length ? h('div', null, h('h3', null, t('imp.mode')), radio('agregar', t('imp.mode.add', { n: repetidas })), radio('reemplazar', t('imp.mode.replace')), confirmRow) : null,
    box)
  const run = once(async close => {
    if (modo.v === 'reemplazar' && !confirm.checked) { fill(box, errBox({ code: 'falta_confirmacion' })); return }
    try {
      const r = await api.post('/api/import', { modo: modo.v, confirm: modo.v === 'reemplazar' ? 'REEMPLAZAR' : undefined, archivo: f.name, usuario: S.user,
        items: m.items.map(i => Object.fromEntries(SEND.map(k => [k, i[k] ?? null]))), catalogo: crit, clases })
      toast(t('imp.done', { n: r.insertadas }) + (r.omitidas.length ? ' ' + t('imp.skipped', { n: r.omitidas.length }) : ''), 'ok')
      S.selected.clear(); close(); go('#/')
    } catch (e) { formError(e, {}, box) }
  })
  modal({ title: t('imp.title'), size: 'lg', body, actions: [{ label: t('cancel'), fn: c => c() }, ...(m.errors.length ? [] : [{ label: t('imp.run', { n: m.items.length }), cls: 'pri', fn: run }])] })
}

const excelDate = iso => (iso ? { t: 'n', v: Math.round((Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86400000), z: 'dd/mm/yyyy' } : null)

async function exportXlsx() {
  const [XLSX, d] = await Promise.all([loadXlsx(), api.get('/api/export')])
  // Same column layout as the source workbook, so the file can be loaded back.
  const extras = []
  const parsed = d.items.map(i => { let x = null; try { x = i.extra ? JSON.parse(i.extra) : null } catch { /* keep null */ } for (const k of Object.keys(x || {})) if (!extras.includes(k)) extras.push(k); return x })
  const head = ['SERIAL', 'ID PIEZA', 'COMPONENTE', 'POSICIÓN SELLO', 'ESTADO', 'UBICACIÓN / POZO', 'CATEGORÍA', 'TIPO', 'UNIDAD', 'CANTIDAD', 'COSTO UNITARIO USD', 'VALOR BRUTO USD', 'VALOR REGISTRADO 11 USD', 'DIF. BRUTO - REG. USD', 'FECHA ÚLT. MOVIMIENTO', 'Nº GUÍA REMISIÓN', 'OBSERVACIONES', 'FILA ORIGINAL', ...extras]
  const inv = [head, ...d.items.map((i, n) => {
    const b = R.valorBruto(i)
    return [i.serial, i.pieza_id, i.componente, i.posicion_sello, i.estado, i.ubicacion, i.categoria, i.tipo, i.unidad, i.cantidad, i.costo_unitario, b, i.valor_registrado,
      b !== null && typeof i.valor_registrado === 'number' ? b - i.valor_registrado : null, excelDate(i.fecha_ult_mov), i.guia_ult, i.observaciones, i.fila_original, ...extras.map(k => (parsed[n] || {})[k] ?? null)]
  })]
  const mov = [['ID', 'REGISTRADO', 'FECHA', 'TIPO', 'ID PIEZA', 'COMPONENTE', 'ESTADO ANTERIOR', 'ESTADO NUEVO', 'UBICACIÓN ANTERIOR', 'UBICACIÓN NUEVA', 'CANTIDAD ANTERIOR', 'CANTIDAD NUEVA', 'UNIDAD', 'GUÍA', 'USUARIO', 'NOTA', 'COSTO UNITARIO USD', 'CATEGORÍA', 'TIPO'],
    ...d.movements.map(m => [m.id, m.ts, excelDate(m.fecha), m.tipo, m.pieza_id, m.componente, m.estado_ant, m.estado_nuevo, m.ubic_ant, m.ubic_nueva, m.cant_ant, m.cant_nueva, m.unidad, m.guia_numero, m.usuario, m.nota, m.costo_unitario, m.categoria, m.tipo_pieza])]
  const gs = [['Nº', 'ESTADO', 'FECHA EMISIÓN', 'ORIGEN', 'DESTINO', 'MOTIVO', 'TRANSPORTISTA', 'PLACA', 'DESTINATARIO', 'FECHA RECEPCIÓN', 'ESTADO EN DESTINO', 'NOTA RECEPCIÓN', 'MOTIVO ANULACIÓN', 'USUARIO', 'OBSERVACIONES'],
    ...d.guias.map(g => [g.numero, g.status, excelDate(g.fecha_emision), g.origen, g.destino, g.motivo, g.transp_nombre, g.transp_placa, g.dest_nombre, excelDate(g.fecha_recepcion), g.estado_destino, g.nota_recepcion, g.motivo_anulacion, g.usuario, g.observaciones])]
  const num = new Map(d.guias.map(g => [g.id, g.numero || `(borrador ${g.id})`]))
  const det = [['GUÍA', 'Nº LÍNEA', 'ID PIEZA', 'SERIAL', 'COMPONENTE', 'UNIDAD', 'CANTIDAD'], ...d.lines.map(l => [num.get(l.guia_id), l.orden, l.pieza_id, l.serial, l.componente, l.unidad, l.cantidad])]
  const wb = XLSX.utils.book_new()
  const sheet = (name, aoa, widths) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = widths.map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, ws, name) }
  sheet('INVENTARIO FINAL', inv, [16, 18, 50, 8, 16, 18, 20, 24, 8, 10, 12, 14, 14, 12, 12, 18, 40, 8])
  sheet('MOVIMIENTOS', mov, [7, 22, 11, 16, 18, 40, 16, 16, 16, 16, 10, 10, 8, 18, 14, 50, 12, 20, 24])
  sheet('GUIAS', gs, [18, 11, 12, 16, 16, 24, 24, 12, 24, 12, 18, 30, 30, 14, 40])
  sheet('GUIAS DETALLE', det, [18, 8, 18, 16, 50, 8, 10])
  XLSX.writeFile(wb, `Inventario_${todayLocal()}.xlsx`)
  toast(t('exp.done', { n: d.items.length }), 'ok')
}
