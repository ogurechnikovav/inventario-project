import { S, reload, claseDe, go } from '../state.js'
import { api } from '../api.js'
import { t } from '../i18n.js'
import { h, fill, sel, field, modal, toast, formError, once, errBox, fmtQty, fmtMoney, fmtDate, fmtNum, estadoBadge, todayLocal } from '../ui.js'
import * as R from '../shared/rules.js'
import { movTable } from './movements.js'

const PAGE = 100
const FLAGS = ['transito', 'sin_costo', 'costo_cero', 'sello', 'por_confirmar', 'contradiccion']

/** Things about a piece that still need attention (same checks as the indicators on the summary page). */
export function flagsOf(it) {
  const f = [], clase = claseDe(it.ubicacion)
  if (it.estado === R.ESTADO_TRANSITO) f.push('transito')
  if (it.costo_unitario === null) f.push('sin_costo')
  else if (it.costo_unitario === 0) f.push('costo_cero')
  if (it.tipo === R.TIPO_SELLO && !it.posicion_sello) f.push('sello')
  if (clase === 'PENDIENTE') f.push('por_confirmar')
  if (it.estado === 'Instalado' && clase !== 'POZO') f.push('contradiccion')
  return f
}

const SORT = {
  pieza_id: i => i.pieza_id, componente: i => i.componente, estado: i => i.estado, ubicacion: i => i.ubicacion, tipo: i => i.tipo,
  cantidad: i => i.cantidad, costo_unitario: i => i.costo_unitario, bruto: i => R.valorBruto(i), fecha_ult_mov: i => i.fecha_ult_mov,
}

function filtered() {
  const f = S.inv
  const q = R.cleanText(f.q), qk = R.piezaKey(q), ql = q.toLowerCase()
  const rows = S.items.filter(it => {
    if (f.estado && it.estado !== f.estado) return false
    if (f.ubicacion && it.ubicacion !== f.ubicacion) return false
    if (f.categoria && it.categoria !== f.categoria) return false
    if (f.tipo && it.tipo !== f.tipo) return false
    if (f.flag && !flagsOf(it).includes(f.flag)) return false
    if (q && !(R.piezaKey(it.pieza_id).includes(qk) || R.piezaKey(it.serial).includes(qk) || it.componente.toLowerCase().includes(ql) || (it.observaciones || '').toLowerCase().includes(ql))) return false
    return true
  })
  const get = SORT[f.sort] || SORT.pieza_id
  rows.sort((x, y) => {
    const a = get(x), b = get(y), an = a === null || a === undefined, bn = b === null || b === undefined
    if (an || bn) return an === bn ? 0 : an ? 1 : -1 // blanks always last
    return f.dir * (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true }))
  })
  return rows
}

export async function inventory() {
  await reload()
  const f = S.inv
  const out = h('div')
  let timer = null

  function draw() {
    const rows = filtered()
    const pages = Math.max(1, Math.ceil(rows.length / PAGE))
    if (f.page >= pages) f.page = pages - 1
    const page = rows.slice(f.page * PAGE, (f.page + 1) * PAGE)
    const nSel = rows.filter(r => S.selected.has(r.id)).length
    const tot = { u: 0, ft: 0, b: 0 }
    for (const r of rows) { if (r.unidad === 'FT') tot.ft += r.cantidad; else tot.u += r.cantidad; tot.b += R.valorBruto(r) ?? 0 }

    const th = (k, label, cls = '') => h('th', { class: 'sort ' + cls, onclick: () => { if (f.sort === k) f.dir = -f.dir; else { f.sort = k; f.dir = 1 } draw() } }, label, f.sort === k ? (f.dir > 0 ? ' ▲' : ' ▼') : '')
    const all = h('input', { type: 'checkbox', checked: rows.length > 0 && nSel === rows.length, indeterminate: nSel > 0 && nSel < rows.length, title: t('inv.selall', { n: rows.length }), 'aria-label': t('inv.selall', { n: rows.length }),
      onchange: e => { for (const r of rows) { if (e.target.checked) S.selected.add(r.id); else S.selected.delete(r.id) } draw() } })

    const body = page.map(it => {
      const fl = flagsOf(it), b = R.valorBruto(it)
      const cb = h('input', { type: 'checkbox', checked: S.selected.has(it.id), 'aria-label': it.pieza_id, onchange: e => { if (e.target.checked) S.selected.add(it.id); else S.selected.delete(it.id); draw() } })
      return h('tr', { class: 'click ' + (S.selected.has(it.id) ? 'sel' : ''), onclick: () => openDetail(it.id) },
        h('td', { onclick: e => e.stopPropagation() }, cb),
        h('td', { class: 'nowrap' }, h('b', null, it.pieza_id), it.serial !== it.pieza_id ? h('div', { class: 'small mut' }, `${t('f.serial')}: ${it.serial}`) : null),
        h('td', null, it.componente, it.posicion_sello ? h('span', { class: 'badge', style: 'margin-left:6px' }, it.posicion_sello) : null,
          fl.filter(x => x !== 'transito').map(x => h('div', { class: 'flag ' + (x === 'contradiccion' ? 'bad' : '') }, '⚠ ' + t('flag.' + x)))),
        h('td', null, estadoBadge(it.estado)),
        h('td', null, it.ubicacion, it.guia_abierta_num ? h('div', { class: 'small mut' }, `→ ${it.guia_abierta_dest} · ${it.guia_abierta_num}`) : null),
        h('td', null, it.tipo),
        h('td', { class: 'num' }, fmtQty(it.cantidad), ' ', h('span', { class: 'small mut' }, it.unidad)),
        h('td', { class: 'num' }, it.costo_unitario === null ? '—' : fmtMoney(it.costo_unitario)),
        h('td', { class: 'num' }, b === null ? '—' : fmtMoney(b)),
        h('td', { class: 'nowrap small' }, fmtDate(it.fecha_ult_mov), it.guia_ult ? h('div', { class: 'mut' }, it.guia_ult) : null))
    })

    const nav = d => { f.page += d; draw(); window.scrollTo(0, 0) }
    fill(out,
      h('div', { class: 'small mut', style: 'margin:0 0 8px' }, t('inv.shown', { n: fmtNum(rows.length), m: fmtNum(S.items.length), u: fmtQty(tot.u), ft: fmtQty(tot.ft), b: fmtMoney(tot.b) })),
      rows.length
        ? h('div', { class: 'tblwrap' }, h('table', null,
          h('thead', null, h('tr', null, h('th', null, all), th('pieza_id', t('f.pieza_id')), th('componente', t('f.componente')), th('estado', t('f.estado')), th('ubicacion', t('f.ubicacion')),
            th('tipo', t('f.tipo')), th('cantidad', t('f.cantidad'), 'num'), th('costo_unitario', t('f.costo_unitario'), 'num'), th('bruto', t('f.valor_bruto'), 'num'), th('fecha_ult_mov', t('f.fecha_ult_mov')))),
          h('tbody', null, body)))
        : h('div', { class: 'card empty' }, S.items.length ? t('inv.none') : t('dash.empty')),
      pages > 1 ? h('div', { class: 'pager' }, h('button', { disabled: f.page === 0, onclick: () => nav(-1) }, '‹'), t('inv.page', { p: f.page + 1, n: pages }), h('button', { disabled: f.page >= pages - 1, onclick: () => nav(1) }, '›')) : null,
      S.selected.size
        ? h('div', { class: 'selbar' }, h('b', null, t('sel.count', { n: S.selected.size })),
          h('button', { onclick: () => openMove([...S.selected].map(id => S.byId.get(id)).filter(Boolean)) }, t('sel.move')),
          h('button', { onclick: toGuide }, t('sel.guide')),
          h('button', { onclick: () => { S.selected.clear(); draw() } }, t('sel.clear')))
        : null)
  }

  const set = (k, v, wait) => { f[k] = v; f.page = 0; clearTimeout(timer); if (wait) timer = setTimeout(draw, 200); else draw() }
  const places = [...new Set([...S.catalogo.ubicacion.map(u => u.valor), ...S.items.map(i => i.ubicacion)])]
  const fsel = (k, opts, blank) => sel(opts, f[k], { 'aria-label': blank, onchange: e => set(k, e.target.value) }, blank)
  const bar = h('div', { class: 'card row' },
    h('input', { type: 'search', class: 'grow', value: f.q, placeholder: t('inv.search'), 'aria-label': t('inv.search'), oninput: e => set('q', e.target.value, true) }),
    fsel('estado', R.ESTADOS, t('inv.all.estado')), fsel('ubicacion', places, t('inv.all.ubicacion')),
    fsel('categoria', S.catalogo.categoria.map(x => x.valor), t('inv.all.categoria')), fsel('tipo', S.catalogo.tipo.map(x => x.valor), t('inv.all.tipo')),
    fsel('flag', FLAGS.map(x => [x, t('flag.' + x)]), t('inv.all.flag')),
    h('button', { onclick: () => { Object.assign(f, { q: '', estado: '', ubicacion: '', categoria: '', tipo: '', flag: '', page: 0 }); S.rerender() } }, t('inv.reset')))

  draw()
  return h('div', null,
    h('div', { class: 'row', style: 'margin-bottom:12px' }, h('h1', { class: 'grow', style: 'margin:0' }, t('nav.inventario')), h('button', { class: 'pri', onclick: () => openForm(null) }, '+ ' + t('inv.new'))),
    bar, out)
}

// ---------------------------------------------------------------- selection -> guide

function toGuide() {
  const items = [...S.selected].map(id => S.byId.get(id)).filter(Boolean)
  const places = new Map()
  for (const i of items) places.set(i.ubicacion, (places.get(i.ubicacion) || 0) + 1)
  const problems = []
  if (items.length > R.MAX_LINEAS_GUIA) problems.push(t('sel.err.max', { n: R.MAX_LINEAS_GUIA }))
  if (places.size > 1) problems.push(t('sel.err.mixed') + ' ' + [...places].map(([p, n]) => `${p} (${n})`).join(', '))
  else if (claseDe(items[0].ubicacion) === 'PENDIENTE') problems.push(t('sel.err.pending', { p: items[0].ubicacion }))
  const transit = items.filter(i => i.guia_abierta_id)
  if (transit.length) problems.push(t('sel.err.transit') + ' ' + transit.slice(0, 10).map(i => i.pieza_id).join(', ') + (transit.length > 10 ? '…' : ''))
  const zero = items.filter(i => !(i.cantidad > 0))
  if (zero.length) problems.push(t('sel.err.zero') + ' ' + zero.slice(0, 10).map(i => i.pieza_id).join(', '))
  if (problems.length) {
    modal({ title: t('sel.guide'), size: 'sm', body: h('div', { class: 'msg bad' }, t('sel.err.title'), h('ul', null, problems.map(p => h('li', null, p)))), actions: [{ label: t('close'), fn: c => c() }] })
    return
  }
  S.draft = { guia: { origen: items[0].ubicacion }, lineas: items.map(i => ({ item_id: i.id, cantidad: i.cantidad })) }
  go('#/guias/nueva')
}

// ---------------------------------------------------------------- piece card

function openDetail(id) {
  const it = S.byId.get(id)
  if (!it) return
  const b = R.valorBruto(it), fl = flagsOf(it), locked = !!it.guia_abierta_id
  const dd = (k, v) => [h('dt', null, t('f.' + k)), h('dd', null, v === null || v === undefined || v === '' ? '—' : v)]
  const hist = h('div', { class: 'mut' }, t('loading'))
  const body = h('div', null,
    locked ? h('div', { class: 'msg warn' }, t('det.locked', { n: it.guia_abierta_num, d: it.guia_abierta_dest }), ' ', h('a', { href: `#/guias/${it.guia_abierta_id}` }, t('det.open.guide'))) : null,
    fl.filter(x => x !== 'transito').map(x => h('div', { class: 'msg ' + (x === 'contradiccion' ? 'bad' : 'warn') }, t('flag.' + x))),
    h('dl', { class: 'dl' },
      dd('pieza_id', it.pieza_id), dd('serial', it.serial), dd('componente', it.componente), dd('estado', estadoBadge(it.estado)), dd('ubicacion', it.ubicacion),
      dd('categoria', it.categoria), dd('tipo', it.tipo), dd('posicion_sello', it.posicion_sello), dd('cantidad', `${fmtQty(it.cantidad)} ${it.unidad}`),
      dd('costo_unitario', it.costo_unitario === null ? null : fmtMoney(it.costo_unitario)), dd('valor_bruto', b === null ? null : fmtMoney(b)),
      dd('valor_registrado', it.valor_registrado === null ? null : fmtMoney(it.valor_registrado)),
      dd('fecha_ult_mov', it.fecha_ult_mov ? fmtDate(it.fecha_ult_mov) : null), dd('guia_ult', it.guia_ult), dd('observaciones', it.observaciones)),
    h('h3', null, t('det.history')), hist)
  const act = (label, fn, cls = '') => ({ label, cls, fn: c => { c(); fn() } })
  modal({ title: it.pieza_id, size: 'lg', body, actions: [
    ...(locked ? [] : [act(t('det.delete'), () => openDelete(it), 'bad'), act(t('sel.move'), () => openMove([it])), act(t('det.edit'), () => openForm(it))]),
    { label: t('close'), fn: c => c() }] })
  api.get(`/api/movements?item_id=${id}&limit=500`).then(r => fill(hist, movTable(r.rows, true))).catch(e => fill(hist, errBox(e)))
}

function openForm(it) {
  const isNew = !it
  const v = it || { unidad: 'Unidad', cantidad: 1, estado: 'Disponible', ubicacion: (S.catalogo.ubicacion.find(u => u.clase === 'BASE') || {}).valor }
  const inp = (k, attrs = {}) => h('input', { value: v[k] ?? '', ...attrs })
  const list = k => S.catalogo[k].map(x => x.valor)
  const F = {
    pieza_id: field(t('f.pieza_id') + ' *', inp('pieza_id', { maxlength: 60 })),
    serial: field(t('f.serial'), inp('serial', { maxlength: 60, placeholder: t('form.serial.ph') })),
    componente: field(t('f.componente') + ' *', inp('componente', { maxlength: 250 }), 'wide'),
    categoria: field(t('f.categoria') + ' *', sel(list('categoria'), v.categoria, {}, '—')),
    tipo: field(t('f.tipo') + ' *', sel(list('tipo'), v.tipo, {}, '—')),
    posicion_sello: field(t('f.posicion_sello'), sel(R.SELLOS, v.posicion_sello, {}, '—')),
    unidad: field(t('f.unidad') + ' *', sel(R.UNIDADES, v.unidad)),
    cantidad: field(t('f.cantidad') + ' *', inp('cantidad', { inputmode: 'decimal' })),
    costo_unitario: field(t('f.costo_unitario'), inp('costo_unitario', { inputmode: 'decimal', placeholder: t('form.cost.ph') })),
    valor_registrado: field(t('f.valor_registrado'), inp('valor_registrado', { inputmode: 'decimal' })),
  }
  if (isNew) {
    F.estado = field(t('f.estado') + ' *', sel(R.ESTADOS.filter(e => e !== R.ESTADO_TRANSITO), v.estado))
    F.ubicacion = field(t('f.ubicacion') + ' *', sel(list('ubicacion'), v.ubicacion))
    F.fecha = field(t('f.fecha') + ' *', h('input', { type: 'date', value: todayLocal(), max: todayLocal() }))
  }
  F.observaciones = field(t('f.observaciones'), h('textarea', { maxlength: 1000 }, v.observaciones || ''), 'wide')
  F.nota = field(isNew ? t('f.nota') : t('form.reason'), h('input', { maxlength: 300 }), 'wide')
  const box = h('div')
  const noLists = !S.catalogo.categoria.length || !S.catalogo.tipo.length
  const body = h('div', null,
    noLists ? h('div', { class: 'msg warn' }, t('form.nolists'), ' ', h('a', { href: '#/ajustes' }, t('nav.ajustes'))) : null,
    isNew ? null : h('div', { class: 'msg info' }, t('form.edit.hint', { e: it.estado, u: it.ubicacion })),
    h('div', { class: 'form' }, Object.values(F)), box)
  const val = k => F[k].ctl.value
  const save = once(async close => {
    const item = Object.fromEntries(['pieza_id', 'serial', 'componente', 'categoria', 'tipo', 'posicion_sello', 'unidad', 'cantidad', 'costo_unitario', 'valor_registrado', 'observaciones'].map(k => [k, val(k)]))
    try {
      if (isNew) {
        Object.assign(item, { estado: val('estado'), ubicacion: val('ubicacion') })
        await api.post('/api/items', { item, fecha: val('fecha'), nota: val('nota'), usuario: S.user })
        toast(t('form.created'), 'ok')
      } else {
        const r = await api.put(`/api/items/${it.id}`, { rev: it.rev, item, nota: val('nota'), usuario: S.user })
        toast(r.sin_cambios ? t('form.nochange') : t('form.saved'), r.sin_cambios ? '' : 'ok')
      }
      close(); S.rerender()
    } catch (e) { formError(e, F, box) }
  })
  modal({ title: isNew ? t('inv.new') : `${t('det.edit')}: ${it.pieza_id}`, body, actions: [{ label: t('cancel'), fn: c => c() }, { label: t('save'), cls: 'pri', fn: save }] })
}

function openDelete(it) {
  const F = { motivo: field(t('f.motivo') + ' *', h('textarea', { maxlength: 500 })) }
  const box = h('div')
  const run = once(async close => {
    try {
      await api.del(`/api/items/${it.id}`, { rev: it.rev, motivo: F.motivo.ctl.value, usuario: S.user })
      S.selected.delete(it.id); toast(t('del.done'), 'ok'); close(); S.rerender()
    } catch (e) { formError(e, F, box) }
  })
  modal({ title: `${t('det.delete')}: ${it.pieza_id}`, size: 'sm', body: h('div', null, h('div', { class: 'msg warn' }, t('del.warn')), F.motivo, box),
    actions: [{ label: t('cancel'), fn: c => c() }, { label: t('det.delete'), cls: 'bad', fn: run }] })
}

function openMove(items) {
  if (!items.length) return
  const F = {
    estado: field(t('f.estado'), sel(R.ESTADOS.filter(e => e !== R.ESTADO_TRANSITO), '', {}, t('move.keep'))),
    ubicacion: field(t('f.ubicacion'), sel(S.catalogo.ubicacion.map(u => u.valor), '', {}, t('move.keep'))),
    fecha: field(t('f.fecha') + ' *', h('input', { type: 'date', value: todayLocal(), max: todayLocal() })),
    guia_ref: field(t('f.guia_ref'), h('input', { maxlength: 40 })),
    nota: field(t('f.nota'), h('input', { maxlength: 500 }), 'wide'),
  }
  const box = h('div')
  const names = items.slice(0, 8).map(i => i.pieza_id).join(', ') + (items.length > 8 ? ` … +${items.length - 8}` : '')
  const run = once(async close => {
    const estado = F.estado.ctl.value, ubicacion = F.ubicacion.ctl.value
    if (!estado && !ubicacion) { fill(box, errBox({ code: 'sin_cambios' })); return }
    try {
      const r = await api.post('/api/items/move', { items: items.map(i => ({ id: i.id, rev: i.rev })), estado, ubicacion, fecha: F.fecha.ctl.value, guia_ref: F.guia_ref.ctl.value, nota: F.nota.ctl.value, usuario: S.user })
      toast(t('move.done', { n: r.movidas }) + (r.omitidas ? ' ' + t('move.skipped', { n: r.omitidas }) : ''), 'ok')
      S.selected.clear(); close(); S.rerender()
    } catch (e) { formError(e, F, box) }
  })
  modal({ title: t('sel.move'), body: h('div', null,
    h('div', { class: 'msg info' }, h('b', null, t('sel.count', { n: items.length })), ': ', names),
    h('div', { class: 'small mut', style: 'margin-bottom:10px' }, t('move.hint')),
    h('div', { class: 'form' }, Object.values(F)), box),
  actions: [{ label: t('cancel'), fn: c => c() }, { label: t('move.apply'), cls: 'pri', fn: run }] })
}
