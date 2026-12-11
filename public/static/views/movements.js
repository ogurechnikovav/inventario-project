import { api } from '../api.js'
import { t } from '../i18n.js'
import { h, sel, errBox, fmtQty, fmtDate, fmtTs, fmtNum } from '../ui.js'

const TIPOS = ['IMPORT', 'ALTA', 'EDICION', 'MOVIMIENTO', 'DIVISION', 'GUIA_EMITIDA', 'GUIA_RECIBIDA', 'GUIA_ANULADA', 'BAJA']
const TIPO_CLS = { MOVIMIENTO: 'b-info', GUIA_EMITIDA: 'b-warn', GUIA_RECIBIDA: 'b-ok', GUIA_ANULADA: 'b-bad', BAJA: 'b-bad', DIVISION: 'b-pur', ALTA: 'b-ok' }
const PAGE = 100

const change = (a, b) => (a === b || a === null || a === undefined ? (b ?? a ?? '—') : b === null || b === undefined ? `${a} → —` : `${a} → ${b}`)

/** Log table. `own` = history of a single piece: the piece columns are left out. */
export function movTable(rows, own = false) {
  if (!rows.length) return h('div', { class: 'empty' }, t('log.none'))
  return h('div', { class: 'tblwrap' }, h('table', null,
    h('thead', null, h('tr', null, h('th', null, t('f.fecha')), h('th', null, t('log.tipo')), own ? null : [h('th', null, t('f.pieza_id')), h('th', null, t('f.componente'))],
      h('th', null, t('f.estado')), h('th', null, t('f.ubicacion')), h('th', { class: 'num' }, t('f.cantidad')), h('th', null, t('f.guia_ult')), h('th', null, t('f.usuario')), h('th', null, t('f.nota')), h('th', null, t('log.registered')))),
    h('tbody', null, rows.map(m => h('tr', null,
      h('td', { class: 'nowrap' }, fmtDate(m.fecha)),
      h('td', null, h('span', { class: 'badge ' + (TIPO_CLS[m.tipo] || '') }, t('mt.' + m.tipo))),
      own ? null : [h('td', { class: 'nowrap' }, m.pieza_id), h('td', null, m.componente || '')],
      h('td', null, change(m.estado_ant, m.estado_nuevo)),
      h('td', null, change(m.ubic_ant, m.ubic_nueva)),
      h('td', { class: 'num' }, change(m.cant_ant === null ? null : fmtQty(m.cant_ant), m.cant_nueva === null ? null : fmtQty(m.cant_nueva)), ' ', m.unidad || ''),
      h('td', { class: 'nowrap' }, m.guia_numero || ''),
      h('td', null, m.usuario || ''),
      h('td', { class: 'small' }, m.nota || ''),
      h('td', { class: 'nowrap small mut' }, fmtTs(m.ts)))))))
}

export async function movements() {
  const st = { q: '', tipo: '', desde: '', hasta: '', page: 0 }
  const body = h('div')
  let seq = 0, timer = null
  async function load() {
    const my = ++seq
    const p = new URLSearchParams({ limit: PAGE, offset: st.page * PAGE })
    for (const k of ['q', 'tipo', 'desde', 'hasta']) if (st[k]) p.set(k, st[k])
    try {
      const r = await api.get('/api/movements?' + p)
      if (my !== seq) return
      const pages = Math.max(1, Math.ceil(r.total / PAGE))
      const nav = d => { st.page += d; load() }
      body.replaceChildren(
        h('div', { class: 'small mut', style: 'margin:0 0 8px' }, t('log.total', { n: fmtNum(r.total) })),
        movTable(r.rows),
        h('div', { class: 'pager' }, h('button', { disabled: st.page === 0, onclick: () => nav(-1) }, '‹'), t('inv.page', { p: st.page + 1, n: pages }), h('button', { disabled: st.page >= pages - 1, onclick: () => nav(1) }, '›')))
    } catch (e) { if (my === seq) body.replaceChildren(errBox(e)) }
  }
  const set = (k, v, wait) => { st[k] = v; st.page = 0; clearTimeout(timer); if (wait) timer = setTimeout(load, 300); else load() }
  const bar = h('div', { class: 'card row' },
    h('input', { type: 'search', class: 'grow', placeholder: t('log.search'), 'aria-label': t('log.search'), oninput: e => set('q', e.target.value, true) }),
    sel(TIPOS.map(x => [x, t('mt.' + x)]), '', { 'aria-label': t('log.tipo'), onchange: e => set('tipo', e.target.value) }, t('log.all.tipo')),
    h('label', { class: 'row small mut' }, t('log.desde'), h('input', { type: 'date', onchange: e => set('desde', e.target.value) })),
    h('label', { class: 'row small mut' }, t('log.hasta'), h('input', { type: 'date', onchange: e => set('hasta', e.target.value) })))
  await load()
  return h('div', null, h('h1', null, t('nav.movimientos')), bar, body)
}
