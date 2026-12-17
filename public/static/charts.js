// Charts without a library: inline SVG for the time axis, plain elements for horizontal bars. No innerHTML.
import { h } from './ui.js'
import { niceTicks } from './shared/analytics.js'

const NS = 'http://www.w3.org/2000/svg'
function s(tag, attrs, ...kids) {
  const el = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v)
  for (const k of kids.flat(3)) if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)))
  return el
}
const px = v => Math.round(v * 100) / 100
const W = 960, H = 250, M = { l: 64, r: 14, t: 10, b: 26 }
const MAX_LABELS = 12

export const legend = items => h('div', { class: 'legend' }, items.map(([cls, label]) => h('span', null, h('i', { class: cls }), label)))

/**
 * Chart over consecutive periods (columns of equal width).
 *   n            number of periods
 *   lo, hi       smallest and biggest value to show (zero is always on the axis)
 *   entero       the values are counts: whole numbers on the axis
 *   fmtAxis(v)   text of an axis mark;  label(i)  text under column i;  read(i)  full text for column i
 *   draw(c)      returns the SVG nodes; c = { x(i) left edge, y(v), bw column width, rect(i, v0, v1, cls), s }
 */
export function timeChart(o) {
  const n = o.n
  const sc = niceTicks(Math.min(0, o.lo), Math.max(0, o.hi), 4, o.entero)
  const pw = W - M.l - M.r, ph = H - M.t - M.b, bw = pw / n
  const x = i => M.l + i * bw
  const y = v => M.t + ph * (1 - (v - sc.min) / (sc.max - sc.min))
  // a bar from v0 to v1; a value that is not zero is never thinner than one pixel
  const rect = (i, v0, v1, cls) => {
    if (v0 === v1) return null
    const top = Math.min(y(v0), y(v1)), hgt = Math.max(1, Math.abs(y(v0) - y(v1))), w = Math.max(1, bw * 0.72)
    return s('rect', { class: cls, x: px(x(i) + (bw - w) / 2), y: px(v1 > v0 ? Math.min(top, y(v0) - hgt) : top), width: px(w), height: px(hgt) })
  }
  const grid = sc.ticks.map(tk => [
    s('line', { class: tk === 0 ? 'ax0' : 'grid', x1: M.l, x2: W - M.r, y1: px(y(tk)), y2: px(y(tk)) }),
    s('text', { class: 'tick', x: M.l - 6, y: px(y(tk) + 4), 'text-anchor': 'end' }, o.fmtAxis(tk))])
  const every = Math.ceil(n / MAX_LABELS), labels = []
  for (let i = 0; i < n; i += every) labels.push(s('text', { class: 'tick', x: px(x(i) + bw / 2), y: H - 8, 'text-anchor': 'middle' }, o.label(i)))

  const mark = s('rect', { class: 'mark', x: M.l, y: M.t, width: px(bw), height: ph, visibility: 'hidden' })
  const read = h('div', { class: 'chart-read small mut', 'aria-live': 'polite' }, o.hint)
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': o.title }, grid, mark, o.draw({ x, y, bw, rect, s }), labels)
  const pick = e => {
    const b = svg.getBoundingClientRect()
    const i = Math.floor(((e.clientX - b.left) / b.width * W - M.l) / bw)
    if (i < 0 || i >= n) return
    mark.setAttribute('x', px(x(i))); mark.setAttribute('visibility', 'visible')
    read.textContent = o.read(i); read.classList.remove('mut')
  }
  svg.addEventListener('pointermove', pick); svg.addEventListener('pointerdown', pick)
  return h('div', { class: 'card chartbox' }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, o.title), o.legend ? legend(o.legend) : null), h('div', { class: 'chart' }, svg), read)
}

/** Line with the area under it: values[i] at the middle of column i, `start` at the left edge of the chart. */
export function linePath(c, start, values, withDots) {
  const pts = [[c.x(0), c.y(start)], ...values.map((v, i) => [c.x(i) + c.bw / 2, c.y(v)])]
  const d = pts.map(([a, b], i) => `${i ? 'L' : 'M'}${px(a)} ${px(b)}`).join(' ')
  const last = pts[pts.length - 1]
  return [
    c.s('path', { class: 'area', d: `${d} L${px(last[0])} ${px(c.y(0))} L${px(pts[0][0])} ${px(c.y(0))} Z` }),
    c.s('path', { class: 'line', d }),
    withDots ? pts.slice(1).map(([a, b]) => c.s('circle', { class: 'dot', cx: px(a), cy: px(b), r: 3 })) : null]
}

/**
 * Horizontal bars. rows: [{ label, parts: [{ cls, value, text }] }]; every bar is scaled to the biggest value of the chart.
 */
export function hbars(title, rows, legendItems) {
  const max = Math.max(0, ...rows.flatMap(r => r.parts.map(p => p.value)))
  return h('div', { class: 'card chartbox' }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, title), legendItems ? legend(legendItems) : null),
    h('div', { class: 'hbars' }, rows.map(r => [
      h('div', { class: 'lb' }, r.label),
      h('div', null, r.parts.map(p => h('div', { class: 'hb' },
        h('div', { class: 'track' }, h('i', { class: p.cls, style: `width:${max > 0 ? Math.max(0, p.value) / max * 100 : 0}%` })), h('span', null, p.text))))])))
}
