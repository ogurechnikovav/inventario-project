// DOM helpers. All data goes through textContent / properties, never innerHTML.
import { t, lang } from './i18n.js'

function add(el, kids) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue
    if (Array.isArray(k)) add(el, k)
    else el.append(k instanceof Node ? k : document.createTextNode(String(k)))
  }
}
const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'readOnly', 'indeterminate'])
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue
    if (k === 'class') el.className = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (PROPS.has(k)) el[k] = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  add(el, kids)
  return el
}

/** Replace the content of an element (null / false / nested arrays are fine). */
export function fill(el, ...kids) { el.replaceChildren(); add(el, kids); return el }

/** <select>. options: strings or [value, label]. `blank` adds a first empty option with that label. */
export function sel(options, value, attrs = {}, blank) {
  const s = h('select', attrs)
  if (blank !== undefined) s.append(h('option', { value: '' }, blank))
  for (const o of options) { const [v, l] = Array.isArray(o) ? o : [o, o]; s.append(h('option', { value: v }, l)) }
  s.value = value ?? ''
  if (s.value !== String(value ?? '') && value) { s.append(h('option', { value }, value)); s.value = value } // keep a value that left the list
  return s
}

/** Labelled field. Returns the <label>; the control is reachable as label.ctl. */
export function field(label, ctl, cls = '') {
  const msg = h('span', { class: 'e' })
  const l = h('label', { class: 'f ' + cls }, label, ctl, msg)
  l.ctl = ctl
  // an error mark belongs to the value that was refused: drop it as soon as the user changes the field
  const clear = () => { ctl.classList.remove('err'); msg.textContent = '' }
  ctl.addEventListener('input', clear); ctl.addEventListener('change', clear)
  return l
}
export function setErrors(fields, errs) {
  for (const f of Object.values(fields)) { f.ctl.classList.remove('err'); f.querySelector('.e').textContent = '' }
  const rest = []
  for (const e of errs || []) {
    const f = fields[e.field]
    if (f) { f.ctl.classList.add('err'); f.querySelector('.e').textContent = t('e.' + e.code) }
    else rest.push(e)
  }
  const first = Object.values(fields).find(f => f.ctl.classList.contains('err'))
  if (first) first.ctl.focus()
  return rest
}

export function modal({ title, body, actions = [], size = '', onClose }) {
  const close = () => { ov.remove(); document.removeEventListener('keydown', esc); if (onClose) onClose() }
  const esc = e => { if (e.key === 'Escape') close() }
  const foot = h('footer', null, actions.map(a => h('button', { class: a.cls || '', onclick: () => a.fn(close) }, a.label)))
  const ov = h('div', { class: 'overlay' },
    h('div', { class: 'modal ' + size, role: 'dialog', 'aria-modal': 'true' },
      h('header', null, h('span', null, title), h('button', { class: 'link', 'aria-label': t('close'), onclick: close }, '✕')),
      h('div', { class: 'body' }, body), actions.length ? foot : null))
  document.body.append(ov)
  document.addEventListener('keydown', esc)
  const f = ov.querySelector('.body input, .body select, .body textarea')
  if (f) f.focus()
  return { close, el: ov }
}

export function confirmBox(title, text, okLabel, cls = 'pri') {
  return new Promise(res => {
    let done = false
    modal({ title, size: 'sm', body: h('div', null, text), onClose: () => { if (!done) res(false) },
      actions: [{ label: t('cancel'), fn: c => c() }, { label: okLabel, cls, fn: c => { done = true; c(); res(true) } }] })
  })
}

export function toast(text, kind = '') {
  let box = document.getElementById('toasts')
  if (!box) { box = h('div', { id: 'toasts' }); document.body.append(box) }
  const el = h('div', { class: 'toast ' + kind, role: 'status' }, text)
  box.append(el)
  setTimeout(() => el.remove(), kind === 'bad' ? 9000 : 4000)
}

const loc = () => (lang() === 'ru' ? 'ru-RU' : 'es-EC')
export const fmtNum = (n, d = 0) => (typeof n === 'number' ? n.toLocaleString(loc(), { minimumFractionDigits: d, maximumFractionDigits: d }) : '—')
export const fmtMoney = n => (typeof n === 'number' ? n.toLocaleString(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—')
export const fmtQty = n => (typeof n === 'number' ? n.toLocaleString(loc(), { maximumFractionDigits: 4 }) : '—')
/** Short form for chart axes: 5 472 904 -> 5,5 млн */
export const fmtCompact = n => (typeof n === 'number' ? n.toLocaleString(loc(), { notation: 'compact', maximumFractionDigits: 1 }) : '—')
/** 0.1234 -> 12,3 % */
export const fmtPct = n => (typeof n === 'number' ? (n * 100).toLocaleString(loc(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %' : '—')
/** Money with an explicit plus for a gain; an amount that rounds to zero has no sign. */
export const fmtSigned = n => (typeof n === 'number' ? (n >= 0.005 ? '+' : '') + fmtMoney(Math.abs(n) < 0.005 ? 0 : n) : '—')
export function fmtDate(iso) {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return lang() === 'ru' ? `${d}.${m}.${y}` : `${d}/${m}/${y}`
}
export function fmtTs(ts) {
  if (!ts) return '—'
  const d = new Date(ts)
  return Number.isNaN(d.getTime()) ? ts : d.toLocaleString(loc(), { dateStyle: 'short', timeStyle: 'short' })
}
export function todayLocal() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const ESTADO_CLS = { 'Disponible': 'b-ok', 'Instalado': 'b-info', 'En locación (no instalado)': 'b-pur', 'En tránsito': 'b-warn', 'Cuarentena': 'b-bad', 'Por verificar': 'b-warn', 'En reparación': 'b-pur', 'Obsoleto': 'b-mut' }
export const estadoBadge = e => h('span', { class: 'badge ' + (ESTADO_CLS[e] || '') }, e)
const GUIA_CLS = { BORRADOR: 'b-mut', EMITIDA: 'b-warn', RECIBIDA: 'b-ok', ANULADA: 'b-bad' }
export const guiaBadge = s => h('span', { class: 'badge ' + (GUIA_CLS[s] || '') }, t('gs.' + s))

/** Human text for an API error: { text, list } */
export function errInfo(e) {
  const code = e.code || 'error_interno'
  const d = e.detail
  if (code === 'validacion' && Array.isArray(d)) return { text: t('e.validacion'), list: d.map(x => `${t('f.' + x.field)}: ${t('e.' + x.code)}`) }
  if (code === 'piezas_con_problemas' && Array.isArray(d)) return { text: t('e.piezas_con_problemas'), list: d.map(x => `${x.pieza || '#' + x.id}: ${t('e.' + x.code)}`) }
  if (code === 'validacion_archivo' && Array.isArray(d)) return { text: t('e.validacion_archivo'), list: d.map(x => `${t('row')} ${x.fila}${x.pieza ? ' (' + x.pieza + ')' : ''} — ${t('f.' + x.field)}: ${t('e.' + x.code)}`) }
  if (code === 'faltan_columnas' && Array.isArray(d)) return { text: t('e.faltan_columnas'), list: d.map(x => t('f.' + x)) }
  if (code === 'numero_duplicado' && d && d.numero) return { text: `${t('e.numero_duplicado')}: ${d.numero}`, list: [] }
  return { text: t('e.' + code), list: [] }
}
export function errBox(e) {
  const { text, list } = errInfo(e)
  return h('div', { class: 'msg bad', role: 'alert' }, text, list.length ? h('ul', null, list.slice(0, 40).map(x => h('li', null, x)), list.length > 40 ? h('li', null, `… +${list.length - 40}`) : null) : null)
}
export function toastErr(e) { const { text, list } = errInfo(e); toast(list.length ? `${text} ${list.slice(0, 3).join('; ')}${list.length > 3 ? '…' : ''}` : text, 'bad') }

/** Show an API error inside a dialog: field errors next to their fields, everything else in `box`. */
export function formError(e, F, box) {
  let rest = e
  if (e.code === 'validacion' && Array.isArray(e.detail)) {
    const r = setErrors(F, e.detail)
    if (!r.length) { box.replaceChildren(); return }
    rest = { code: e.code, detail: r }
  } else if (e.code === 'pieza_duplicada' && F.pieza_id) {
    setErrors(F, [{ field: 'pieza_id', code: 'pieza_duplicada' }]); box.replaceChildren(); return
  } else if (!e.code) console.error(e)
  box.replaceChildren(errBox(rest))
}

/** Wrap an async handler so a second click while it is still running is ignored. */
export function once(fn) {
  let busy = false
  return async (...a) => { if (busy) return; busy = true; try { return await fn(...a) } finally { busy = false } }
}
