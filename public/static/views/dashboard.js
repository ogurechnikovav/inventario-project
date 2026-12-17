import { S, reload, claseDe, go } from '../state.js'
import { t } from '../i18n.js'
import { h, fmtNum, fmtMoney, fmtQty } from '../ui.js'
import * as R from '../shared/rules.js'

export function toInv(f) {
  S.inv = { ...S.inv, q: '', estado: '', ubicacion: '', categoria: '', tipo: '', flag: '', page: 0, ...f }
  go('#/inventario')
}

const COLS = ['registros', 'unidades', 'ft', 'bruto', 'registrado', 'sin_costo']
const fmt = { registros: fmtNum, unidades: fmtQty, ft: fmtQty, bruto: fmtMoney, registrado: fmtMoney, sin_costo: fmtNum }
const cells = g => COLS.map(k => h('td', { class: 'num' }, fmt[k](g[k])))

function groupTable(title, groups, names, key) {
  const tot = Object.fromEntries(COLS.map(k => [k, 0]))
  const rows = names.map(n => {
    for (const k of COLS) tot[k] += groups[n][k]
    return h('tr', { class: 'click', onclick: () => toInv({ [key]: n }) }, h('td', null, n), cells(groups[n]))
  })
  return h('div', null, h('h2', null, title),
    h('div', { class: 'tblwrap' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, title), COLS.map(k => h('th', { class: 'num' }, t('col.' + k))))),
      h('tbody', null, rows),
      h('tfoot', null, h('tr', null, h('td', null, t('col.total')), cells(tot))))))
}

export async function dashboard() {
  await reload()
  if (!S.items.length) {
    return h('div', { class: 'card empty' }, h('h1', null, t('dash.empty')), h('p', null, t('dash.empty.hint')),
      h('div', { class: 'row', style: 'justify-content:center' },
        h('button', { class: 'pri', onclick: () => go('#/ajustes') }, t('dash.empty.import')),
        h('button', { onclick: () => go('#/inventario') }, t('dash.empty.manual'))))
  }
  const s = R.summarize(S.items, claseDe)
  const kpi = (label, value, o = {}) => h('div', { class: `kpi ${o.cls || ''} ${o.f ? 'click' : ''}`, onclick: o.f ? () => toInv(o.f) : null, title: o.f ? t('k.open') : null },
    h('div', { class: 'v' }, value), h('div', { class: 'l' }, label))
  const warn = n => (n > 0 ? 'warn' : '')
  const kpis = h('div', { class: 'kpis' },
    kpi(t('k.registros'), fmtNum(s.total.registros)),
    kpi(t('k.bruto'), fmtMoney(s.total.bruto)),
    kpi(t('k.registrado'), fmtMoney(s.total.registrado)),
    kpi(t('k.diferencia'), fmtMoney(s.diferencia)),
    kpi(t('k.transito'), fmtNum(s.en_transito), { f: { flag: 'transito' }, cls: warn(s.en_transito) }),
    kpi(t('k.sin_costo'), fmtNum(s.total.sin_costo), { f: { flag: 'sin_costo' }, cls: warn(s.total.sin_costo) }),
    kpi(t('k.costo_cero'), fmtNum(s.costo_cero), { f: { flag: 'costo_cero' }, cls: warn(s.costo_cero) }),
    kpi(t('k.sellos'), fmtNum(s.sellos_sin_posicion), { f: { flag: 'sello' }, cls: warn(s.sellos_sin_posicion) }),
    kpi(t('k.por_confirmar'), fmtNum(s.ubic_por_confirmar), { f: { flag: 'por_confirmar' }, cls: warn(s.ubic_por_confirmar) }),
    kpi(t('k.contradiccion'), fmtNum(s.instalado_sin_pozo), { f: { flag: 'contradiccion' }, cls: s.instalado_sin_pozo > 0 ? 'bad' : '' }),
    kpi(t('k.pozos'), fmtNum(s.pozos_con_instalado)))
  const estados = R.ESTADOS.filter(e => s.porEstado[e]).concat(Object.keys(s.porEstado).filter(e => !R.ESTADOS.includes(e)))
  const byCount = g => Object.keys(g).sort((a, b) => g[b].registros - g[a].registros || a.localeCompare(b))
  return h('div', null, h('h1', null, t('nav.resumen')), kpis,
    groupTable(t('f.estado'), s.porEstado, estados, 'estado'),
    groupTable(t('f.categoria'), s.porCategoria, byCount(s.porCategoria), 'categoria'),
    groupTable(t('f.ubicacion'), s.porUbicacion, byCount(s.porUbicacion), 'ubicacion'))
}
