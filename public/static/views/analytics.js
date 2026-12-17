// Analytics: what the stock is worth (by group, ABC, age) and how it moved (turnover from the log).
import { S, reload, claseDe } from '../state.js'
import { api } from '../api.js'
import { t } from '../i18n.js'
import { h, fill, sel, fmtNum, fmtMoney, fmtQty, fmtPct, fmtSigned, fmtCompact, fmtDate, todayLocal } from '../ui.js'
import * as A from '../shared/analytics.js'
import { toInv } from './dashboard.js'
import { timeChart, linePath, hbars } from '../charts.js'

// what the page remembers while the user walks through the app
const ST = { tab: 'mov', grupo: 'categoria', abcAll: false, desde: '', hasta: '', paso: '' }
const ABC_TOP = 30, TOP_RUTAS = 10, TOP_LUGARES = 12

const GROUPS = {
  categoria: { label: 'f.categoria', key: i => i.categoria, filter: k => ({ categoria: k }) },
  tipo: { label: 'f.tipo', key: i => i.tipo, filter: k => ({ tipo: k }) },
  ubicacion: { label: 'f.ubicacion', key: i => i.ubicacion, filter: k => ({ ubicacion: k }) },
  estado: { label: 'f.estado', key: i => i.estado, filter: k => ({ estado: k }) },
  clase: { label: 'f.clase', key: i => claseDe(i.ubicacion), show: k => t('clase.' + k) },
}

const N = label => ({ n: label })                       // numeric column header
const num = (v, cls = '') => h('td', { class: 'num ' + cls }, v)
const sign = v => (v > 0.005 ? 'pos' : v < -0.005 ? 'neg' : '')
const kpi = (label, value, o = {}) => h('div', { class: `kpi ${o.cls || ''} ${o.f ? 'click' : ''}`, onclick: o.f ? () => toInv(o.f) : null, title: o.f ? t('k.open') : null },
  h('div', { class: 'v' }, value), h('div', { class: 'l' }, label))
const bar = part => h('div', { class: 'bar' }, h('i', { style: `width:${Math.max(0, Math.min(1, part)) * 100}%` }))
const hint = (...kids) => h('div', { class: 'small mut', style: 'margin:0 0 8px' }, kids)
function tbl(head, rows, foot) {
  return h('div', { class: 'tblwrap' }, h('table', null,
    h('thead', null, h('tr', null, head.map(c => (c && c.n !== undefined ? h('th', { class: 'num' }, c.n) : h('th', null, c))))),
    h('tbody', null, rows), foot ? h('tfoot', null, foot) : null))
}

export async function analytics() {
  const [, log] = await Promise.all([reload(), api.get('/api/analytics/movements')])
  const body = h('div'), tabs = h('div', { class: 'tabs', role: 'tablist' })
  const draw = () => {
    fill(tabs, [['mov', 'an.tab.mov'], ['valor', 'an.tab.valor']].map(([k, label]) =>
      h('button', { class: ST.tab === k ? 'on' : '', role: 'tab', 'aria-selected': ST.tab === k ? 'true' : 'false', onclick: () => { ST.tab = k; draw() } }, t(label))))
    fill(body, ST.tab === 'valor' ? valueTab(draw) : moveTab(log.rows, draw))
  }
  draw()
  return h('div', null, h('h1', null, t('nav.analitica')), tabs, body)
}

// ---------------------------------------------------------------- value of the stock

function valueTab(draw) {
  if (!S.items.length) return h('div', { class: 'card empty' }, t('dash.empty'))
  const tot = A.totals(S.items)
  const cero = S.items.filter(i => i.costo_unitario === 0).length
  const warn = n => (n > 0 ? 'warn' : '')
  const kpis = h('div', { class: 'kpis' },
    kpi(t('k.bruto'), fmtMoney(tot.bruto)), kpi(t('k.registrado'), fmtMoney(tot.registrado)), kpi(t('k.diferencia'), fmtMoney(tot.bruto - tot.registrado)),
    kpi(t('an.k.priced'), `${fmtNum(tot.registros - tot.sin_costo)} / ${fmtNum(tot.registros)}`),
    kpi(t('k.sin_costo'), fmtNum(tot.sin_costo), { f: { flag: 'sin_costo' }, cls: warn(tot.sin_costo) }),
    kpi(t('k.costo_cero'), fmtNum(cero), { f: { flag: 'costo_cero' }, cls: warn(cero) }))

  // --- by group
  const G = GROUPS[ST.grupo]
  const g = A.groupValue(S.items, G.key)
  const top = Math.max(...g.rows.map(r => r.share), 0)
  const cells = r => [num(fmtNum(r.registros)), num(fmtQty(r.unidades)), num(fmtQty(r.ft)), num(fmtMoney(r.bruto))]
  const groupRows = g.rows.map(r => h('tr', G.filter ? { class: 'click', title: t('k.open'), onclick: () => toInv(G.filter(r.key)) } : null,
    h('td', null, G.show ? G.show(r.key) : r.key), cells(r), num(fmtPct(r.share)), h('td', null, bar(top > 0 ? r.share / top : 0)), num(fmtMoney(r.registrado)), num(fmtNum(r.sin_costo))))
  const pick = sel(Object.entries(GROUPS).map(([k, x]) => [k, t(x.label)]), ST.grupo, { 'aria-label': t('an.group.by'), onchange: e => { ST.grupo = e.target.value; draw() } })
  const byGroup = h('div', null,
    h('div', { class: 'row', style: 'margin:18px 0 8px' }, h('h2', { style: 'margin:0' }, t('an.group.title')), h('label', { class: 'row small mut' }, t('an.group.by'), pick)),
    tbl([t(G.label), N(t('col.registros')), N(t('col.unidades')), N(t('col.ft')), N(t('col.bruto')), N(t('an.share')), '', N(t('col.registrado')), N(t('col.sin_costo'))], groupRows,
      h('tr', null, h('td', null, t('col.total')), cells(g.total), num(fmtPct(g.total.bruto > 0 ? 1 : 0)), h('td'), num(fmtMoney(g.total.registrado)), num(fmtNum(g.total.sin_costo)))))

  // --- ABC by component name
  const abc = A.abc(S.items, i => i.componente)
  const CLS = { A: 'b-info', B: 'b-warn', C: 'b-mut' }
  const badge = c => h('span', { class: 'badge ' + CLS[c] }, c)
  const nombres = abc.rows.length
  const sumRows = ['A', 'B', 'C'].map(c => {
    const x = abc.resumen[c]
    return h('tr', null, h('td', null, badge(c)), num(fmtNum(x.n)), num(fmtPct(nombres ? x.n / nombres : 0)), num(fmtMoney(x.bruto)), num(fmtPct(abc.total.bruto > 0 ? x.bruto / abc.total.bruto : 0)))
  })
  const shown = ST.abcAll ? abc.rows : abc.rows.slice(0, ABC_TOP)
  const abcRows = shown.map((r, i) => h('tr', { class: 'click', title: t('k.open'), onclick: () => toInv({ q: r.key }) },
    num(i + 1), h('td', null, r.key), h('td', null, badge(r.clase)), cells(r), num(fmtPct(r.share)), num(fmtPct(r.cum))))
  const abcBox = h('div', null, h('h2', null, t('an.abc.title')),
    hint(t('an.abc.hint'), abc.sin_precio ? ' ' + t('an.abc.sinprecio', { n: fmtNum(abc.sin_precio) }) : null),
    tbl([t('an.abc.clase'), N(t('an.abc.nombres')), N(t('an.abc.pnombres')), N(t('col.bruto')), N(t('an.share'))], sumRows),
    h('div', { style: 'height:10px' }),
    tbl([N('#'), t('f.componente'), t('an.abc.clase'), N(t('col.registros')), N(t('col.unidades')), N(t('col.ft')), N(t('col.bruto')), N(t('an.share')), N(t('an.cum'))], abcRows),
    nombres > ABC_TOP ? h('div', { class: 'pager' }, h('button', { onclick: () => { ST.abcAll = !ST.abcAll; draw() } }, ST.abcAll ? t('an.abc.less') : t('an.abc.more', { n: fmtNum(nombres) }))) : null)

  // --- how long the pieces have been standing
  const ag = A.aging(S.items, todayLocal())
  const band = r => (r.sin_fecha ? t('an.age.none') : r.hasta === null ? t('an.age.over', { a: r.desde - 1 }) : t('an.age.band', { a: r.desde, b: r.hasta }))
  const ageBox = h('div', null, h('h2', null, t('an.age.title')), hint(t('an.age.hint')),
    tbl([t('an.age.title'), N(t('col.registros')), N(t('col.unidades')), N(t('col.ft')), N(t('col.bruto')), N(t('an.share')), ''],
      ag.rows.map(r => h('tr', null, h('td', null, band(r)), cells(r), num(fmtPct(r.share)), h('td', null, bar(r.share)))),
      h('tr', null, h('td', null, t('col.total')), cells(ag.total), num(fmtPct(ag.total.bruto > 0 ? 1 : 0)), h('td'))))

  return h('div', null, kpis, hint(t('an.val.hint')), byGroup, abcBox, ageBox)
}

// ---------------------------------------------------------------- turnover from the log

function moveTab(rows, draw) {
  const hoy = todayLocal()
  const setP = (desde, hasta) => { ST.desde = desde; ST.hasta = hasta; draw() }
  const date = k => h('input', { type: 'date', value: ST[k], 'aria-label': `${t('an.p.title')}: ${t(k === 'desde' ? 'log.desde' : 'log.hasta')}`, onchange: e => { ST[k] = e.target.value; draw() } })
  const quick = (label, desde) => h('button', { class: ST.desde === desde && !ST.hasta ? 'pri' : '', onclick: () => setP(desde, '') }, label)
  const period = h('div', { class: 'card row' }, h('b', null, t('an.p.title')),
    h('label', { class: 'row small mut' }, t('log.desde'), date('desde')), h('label', { class: 'row small mut' }, t('log.hasta'), date('hasta')),
    quick(t('an.p.all'), ''), quick(t('an.p.30'), A.addDays(hoy, -29)), quick(t('an.p.90'), A.addDays(hoy, -89)), quick(t('an.p.year'), hoy.slice(0, 4) + '-01-01'),
    h('label', { class: 'row small mut' }, t('an.paso.label'),
      sel([['', t('an.paso.auto')], ...A.PASOS.map(p => [p, t('an.paso.' + p)])], ST.paso, { 'aria-label': t('an.paso.label'), onchange: e => { ST.paso = e.target.value; draw() } })))
  if (ST.desde && ST.hasta && ST.desde > ST.hasta) return h('div', null, period, h('div', { class: 'msg bad', role: 'alert' }, t('an.p.bad')))

  const r = A.movementReport(rows, { desde: ST.desde, hasta: ST.hasta })
  const f = r.flujos
  const kpis = h('div', { class: 'kpis' },
    kpi(t('an.k.inicio'), fmtMoney(r.inicio)), kpi(t('an.k.entra'), fmtMoney(f.inicial + f.altas)), kpi(t('an.k.sale'), fmtMoney(f.bajas)),
    kpi(t('an.k.ajustes'), fmtSigned(f.ajustes)), kpi(t('an.k.fin'), fmtMoney(r.fin)),
    kpi(t('an.k.traslado'), fmtMoney(r.traslados.valor)), kpi(t('an.k.traslado_n'), fmtNum(r.traslados.registros)))

  // the log replayed from its first row must give exactly what the stock is worth now
  const stock = A.totals(S.items).bruto
  const okLog = Math.abs(r.total_log - stock) <= 0.005
  const notes = h('div', null, hint(t('an.mov.hint'), r.sin_precio ? ' ' + t('an.mov.sinprecio', { n: fmtNum(r.sin_precio) }) : null),
    okLog ? hint(t('an.mov.ok', { v: fmtMoney(stock) })) : h('div', { class: 'msg warn', role: 'alert' }, t('an.mov.mismatch', { a: fmtMoney(r.total_log), b: fmtMoney(stock) })))
  if (!r.registros) return h('div', null, period, kpis, notes, h('div', { class: 'card empty' }, t('an.mov.empty')))
  const soloInicial = r.porTipo.every(x => x.tipo === 'IMPORT')

  const tr = r.traslados
  // --- the same flows cut into days, weeks or months: the charts and the table by period use one series
  const sr = A.timeSeries(rows, { desde: ST.desde, hasta: ST.hasta, paso: ST.paso, hoy })
  const B = sr.buckets
  const per = b => (sr.paso === 'dia' ? fmtDate(b.desde) : `${fmtDate(b.desde)} – ${fmtDate(b.hasta)}`)
  const axis = i => (sr.paso === 'mes' ? fmtDate(B[i].key).slice(3) : fmtDate(B[i].desde).slice(0, 5))
  const base = { n: B.length, label: axis, hint: t('an.ch.hint') }
  const money = { ...base, fmtAxis: fmtCompact }
  const adj = b => [Math.max(0, b.ajustes), Math.min(0, b.ajustes)]
  // The opening balance is one huge load on one day: on the bar charts it would hide everything else, so they leave it out.
  const OPS = A.TIPOS_LOG.filter(k => k !== 'IMPORT')
  const nOps = b => b.registros - (b.ops.IMPORT || 0)
  const nIni = B.reduce((n, b) => n + (b.ops.IMPORT || 0), 0)
  const hayFlujo = B.some(b => b.altas || b.bajas || b.ajustes)
  const noChart = (title, text) => h('div', { class: 'card chartbox' }, h('h3', null, title), h('div', { class: 'empty' }, text))
  const charts = h('div', null, h('h2', null, t('an.ch.title')),
    ST.paso && sr.paso !== ST.paso ? h('div', { class: 'msg info' }, t('an.ch.coarse', { p: t('an.paso.' + sr.paso) })) : null,
    sr.recortado ? h('div', { class: 'msg info' }, t('an.ch.cut')) : null,
    nIni ? hint(t('an.ch.sinini', { n: fmtNum(nIni), v: fmtMoney(f.inicial) })) : null,
    timeChart({ ...money, title: t('an.ch.valor'), lo: 0, hi: Math.max(sr.inicio, ...B.map(b => b.fin)),
      read: i => t('an.ch.valor.read', { p: per(B[i]), v: fmtMoney(B[i].fin), d: fmtSigned(B[i].delta) }),
      draw: c => linePath(c, sr.inicio, B.map(b => b.fin), B.length <= 62) }),
    hayFlujo
      ? timeChart({ ...money, title: t('an.ch.flujo'), legend: [['c-in', t('an.col.altas')], ['c-out', t('an.col.bajas')], ['c-adj', t('an.col.ajustes')]],
        lo: Math.min(...B.map(b => adj(b)[1] - b.bajas)), hi: Math.max(...B.map(b => b.altas + adj(b)[0])),
        read: i => t('an.ch.flujo.read', { p: per(B[i]), a: fmtMoney(B[i].altas), b: fmtMoney(B[i].bajas), c: fmtSigned(B[i].ajustes) }),
        draw: c => B.map((b, i) => { const [up, dn] = adj(b); return [c.rect(i, 0, b.altas, 'c-in'), c.rect(i, b.altas, b.altas + up, 'c-adj'), c.rect(i, 0, -b.bajas, 'c-out'), c.rect(i, -b.bajas, -b.bajas + dn, 'c-adj')] }) })
      : noChart(t('an.ch.flujo'), t('an.ch.flujo.none')),
    tr.registros
      ? timeChart({ ...money, title: t('an.ch.tras'), lo: 0, hi: Math.max(...B.map(b => b.traslado)),
        read: i => t('an.ch.tras.read', { p: per(B[i]), v: fmtMoney(B[i].traslado), n: fmtNum(B[i].traslado_n) }),
        draw: c => B.map((b, i) => (b.traslado_n ? c.rect(i, 0, b.traslado, 'c-mov') ?? c.s('rect', { class: 'c-mov', x: c.x(i) + c.bw * 0.14, y: c.y(0) - 1, width: Math.max(1, c.bw * 0.72), height: 1 }) : null)) })
      : noChart(t('an.ch.tras'), t('an.ruta.none')),
    B.some(b => nOps(b))
      ? timeChart({ ...base, title: t('an.ch.ops'), entero: true, fmtAxis: v => fmtNum(v), legend: r.porTipo.filter(x => x.tipo !== 'IMPORT').map(x => ['op-' + x.tipo, t('mt.' + x.tipo)]),
        lo: 0, hi: Math.max(...B.map(nOps)),
        read: i => (nOps(B[i]) ? `${t('an.ch.ops.read', { p: per(B[i]), n: fmtNum(nOps(B[i])) })} — ${OPS.filter(k => B[i].ops[k]).map(k => `${t('mt.' + k)}: ${fmtNum(B[i].ops[k])}`).join(', ')}` : t('an.ch.ops.none', { p: per(B[i]) }))
          + (B[i].ops.IMPORT ? ` · ${t('mt.IMPORT')}: ${fmtNum(B[i].ops.IMPORT)}` : ''),
        draw: c => B.map((b, i) => { let at = 0; return OPS.filter(k => b.ops[k]).map(k => c.rect(i, at, at += b.ops[k], 'op-' + k)) }) })
      : noChart(t('an.ch.ops'), t('an.ch.ops.vacio')),
    r.rutas.length ? hbars(t('an.ch.rutas'), r.rutas.slice(0, TOP_RUTAS).map(x => ({ label: `${x.origen} → ${x.destino}`,
      parts: [{ cls: 'c-mov', value: x.valor, text: t('an.ch.n', { v: fmtMoney(x.valor), n: fmtNum(x.registros) }) }] }))) : null,
    r.porLugar.length ? hbars(t('an.ch.lugares'), r.porLugar.slice(0, TOP_LUGARES).map(x => ({ label: x.lugar, parts: [
      { cls: 'c-in', value: x.entra, text: t('an.ch.n', { v: fmtMoney(x.entra), n: fmtNum(x.entra_n) }) },
      { cls: 'c-out', value: x.sale, text: t('an.ch.n', { v: fmtMoney(x.sale), n: fmtNum(x.sale_n) }) }] })), [['c-in', t('an.lg.entra')], ['c-out', t('an.lg.sale')]]) : null)

  const mes = h('div', null, h('h2', null, t('an.mes.title')),
    tbl([t('an.col.mes'), N(t('an.col.ops')), N(t('an.col.inicial')), N(t('an.col.altas')), N(t('an.col.bajas')), N(t('an.col.ajustes')), N(t('an.col.traslado')), N(t('an.col.fin'))],
      B.filter(m => m.registros).map(m => h('tr', null, h('td', { class: 'nowrap' }, per(m)), num(fmtNum(m.registros)), num(fmtMoney(m.inicial)), num(fmtMoney(m.altas)), num(fmtMoney(m.bajas)),
        num(fmtSigned(m.ajustes), sign(m.ajustes)), num(fmtMoney(m.traslado)), num(fmtMoney(m.fin)))),
      h('tr', null, h('td', null, t('col.total')), num(fmtNum(r.registros)), num(fmtMoney(f.inicial)), num(fmtMoney(f.altas)), num(fmtMoney(f.bajas)),
        num(fmtSigned(f.ajustes), sign(f.ajustes)), num(fmtMoney(r.traslados.valor)), num(fmtMoney(r.fin)))))

  const tipo = h('div', null, h('h2', null, t('an.tipo.title')),
    tbl([t('log.tipo'), N(t('an.col.ops')), N(t('an.col.piezas')), N(t('an.col.valor'))],
      r.porTipo.map(x => h('tr', null, h('td', null, t('mt.' + x.tipo)), num(fmtNum(x.registros)), num(fmtNum(x.piezas)), num(fmtMoney(x.valor))))))

  const rutas = h('div', null, h('h2', null, t('an.ruta.title')), !r.rutas.length ? h('div', { class: 'card empty' }, t('an.ruta.none')) :
    tbl([t('f.origen'), t('f.destino'), N(t('an.col.ops')), N(t('col.unidades')), N(t('col.ft')), N(t('col.bruto'))],
      r.rutas.map(x => h('tr', null, h('td', null, x.origen), h('td', null, '→ ' + x.destino), num(fmtNum(x.registros)), num(fmtQty(x.unidades)), num(fmtQty(x.ft)), num(fmtMoney(x.valor)))),
      h('tr', null, h('td', null, t('col.total')), h('td'), num(fmtNum(tr.registros)), num(fmtQty(tr.unidades)), num(fmtQty(tr.ft)), num(fmtMoney(tr.valor)))))

  const lugares = !r.porLugar.length ? null : h('div', null, h('h2', null, t('an.lugar.title')),
    tbl([t('f.ubicacion'), N(t('an.col.entra_n')), N(t('an.col.entra')), N(t('an.col.sale_n')), N(t('an.col.sale')), N(t('an.col.saldo'))],
      r.porLugar.map(x => h('tr', { class: 'click', title: t('k.open'), onclick: () => toInv({ ubicacion: x.lugar }) }, h('td', null, x.lugar), num(fmtNum(x.entra_n)), num(fmtMoney(x.entra)),
        num(fmtNum(x.sale_n)), num(fmtMoney(x.sale)), num(fmtSigned(x.saldo), sign(x.saldo))))))

  return h('div', null, period, kpis, notes, soloInicial ? h('div', { class: 'msg info' }, t('an.mov.onlyinit')) : null, charts, h('h2', null, t('an.tablas')), mes, tipo, rutas, lugares)
}
