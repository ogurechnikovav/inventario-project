import { S } from './state.js'
import { t, lang, setLang, LANGS } from './i18n.js'
import { h, errBox } from './ui.js'
import { dashboard } from './views/dashboard.js'
import { inventory } from './views/inventory.js'
import { movements } from './views/movements.js'
import { guiasList, guiaNew, guiaView } from './views/guias.js'
import { settings } from './views/settings.js'
import { analytics } from './views/analytics.js'

const ROUTES = [
  [/^#\/$/, dashboard], [/^#\/inventario$/, inventory], [/^#\/movimientos$/, movements], [/^#\/guias$/, guiasList],
  [/^#\/guias\/nueva$/, guiaNew], [/^#\/guias\/(\d+)$/, guiaView], [/^#\/analitica$/, analytics], [/^#\/ajustes$/, settings],
]
const NAV = [['#/', 'nav.resumen'], ['#/inventario', 'nav.inventario'], ['#/guias', 'nav.guias'], ['#/movimientos', 'nav.movimientos'], ['#/analitica', 'nav.analitica'], ['#/ajustes', 'nav.ajustes']]

function top(hash) {
  const on = p => (p === '#/' ? hash === '#/' : hash === p || hash.startsWith(p + '/'))
  const user = h('input', { value: S.user, placeholder: t('top.user'), 'aria-label': t('top.user'), maxlength: 60,
    onchange: e => { S.user = e.target.value.trim(); localStorage.setItem('inv_user', S.user) } })
  const lg = h('select', { 'aria-label': 'Idioma / Язык', onchange: e => { setLang(e.target.value); render() } }, LANGS.map(([v, l]) => h('option', { value: v }, l)))
  lg.value = lang()
  return h('div', { class: 'top' },
    h('div', { class: 'brand' }, t('app.title')),
    h('nav', null, NAV.map(([p, k]) => h('a', { href: p, class: on(p) ? 'on' : '' }, t(k)))),
    h('div', { class: 'right' }, user, lg))
}

let seq = 0
async function render() {
  const my = ++seq
  const hash = location.hash || '#/'
  document.querySelectorAll('.overlay').forEach(o => o.remove())
  const main = h('main', null, h('div', { class: 'empty' }, t('loading')))
  document.getElementById('app').replaceChildren(top(hash), main)
  document.title = t('app.title')
  document.documentElement.lang = lang()
  const route = ROUTES.find(([re]) => re.test(hash))
  if (!route) { location.replace('#/'); return }
  try {
    const el = await route[1](...hash.match(route[0]).slice(1))
    if (my === seq) main.replaceChildren(el)
  } catch (e) {
    if (!e.code) console.error(e)
    if (my === seq) main.replaceChildren(errBox(e))
  }
}

S.rerender = render
window.addEventListener('hashchange', render)
render()
