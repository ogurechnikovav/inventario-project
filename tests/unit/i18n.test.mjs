// Every text key used by the interface and every error code the server can return must exist in both languages.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DICT, t, setLang } from '../../public/static/i18n.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8')
const client = ['api.js', 'app.js', 'state.js', 'ui.js', 'charts.js', ...fs.readdirSync(path.join(root, 'public/static/views')).map(f => 'views/' + f)].map(f => read('public/static', f)).join('\n')
const server = ['index.js', 'guias.js', 'db.js', 'http.js'].map(f => read('src', f)).join('\n') + read('public/static/shared/rules.js')
const all = (src, re) => [...new Set([...src.matchAll(re)].map(m => m[1]))]

test('both dictionaries have exactly the same keys', () => {
  const ru = Object.keys(DICT.ru).sort(), es = Object.keys(DICT.es).sort()
  assert.deepEqual(ru.filter(k => !(k in DICT.es)), [], 'missing in es')
  assert.deepEqual(es.filter(k => !(k in DICT.ru)), [], 'missing in ru')
})

test('placeholders match between languages', () => {
  const ph = s => (s.match(/\{\w+\}/g) || []).sort().join()
  for (const k of Object.keys(DICT.ru)) assert.equal(ph(DICT.ru[k]), ph(DICT.es[k]), k)
})

test('every literal key used in the interface exists', () => {
  const keys = all(client, /\bt\('([a-zA-Z0-9_.]+)'[,)]/g)
  assert.ok(keys.length > 150)
  assert.deepEqual(keys.filter(k => !(k in DICT.ru)), [])
})

test('every error code and field name the server can send has a text', () => {
  const codes = new Set([
    ...all(server, /ApiError\(\d+, '([a-z_]+)'/g), ...all(server, /code: '([a-z_]+)'/g), ...all(server, /\bp\('([a-z_]+)'\)/g),
    ...all(server, /err\([a-z_.']+, '([a-z_]+)'\)/g), ...all(server, /\? null : '([a-z_]+)'/g),
    ...all(client, /code: '([a-z_]+)'/g), ...all(client, /ApiErr\(0, '([a-z_]+)'/g), 'error_interno',
  ])
  assert.ok(codes.size > 45)
  assert.deepEqual([...codes].filter(c => !(`e.${c}` in DICT.ru)), [])
  const fields = new Set([...all(server, /field: '([a-z_]+)'/g), ...all(server, /err\('([a-z_]+)'/g), ...all(server, /checkFecha\([^,]+, '([a-z_]+)'/g),
    ...all(server, /for \(const f of \[([^\]]+)\]\)/g).flatMap(s => s.match(/[a-z_]+/g))])
  assert.deepEqual([...fields].filter(f => !(`f.${f}` in DICT.ru)), [])
})

test('dynamic key families are complete', () => {
  const need = {
    'mt.': all(server, /tipo: '([A-Z_]+)'/g), 'gs.': ['BORRADOR', 'EMITIDA', 'RECIBIDA', 'ANULADA'], 'clase.': ['BASE', 'POZO', 'PENDIENTE'],
    'flag.': all(client, /f\.push\('([a-z_]+)'\)/g), 'col.': ['registros', 'unidades', 'ft', 'bruto', 'registrado', 'sin_costo', 'total'],
    'an.paso.': ['auto', 'dia', 'semana', 'mes'],
  }
  assert.equal(need['mt.'].length, 9); assert.equal(need['flag.'].length, 6)
  for (const [pre, list] of Object.entries(need)) assert.deepEqual(list.filter(k => !((pre + k) in DICT.ru)), [], pre)
})

test('t() fills placeholders and shows unknown keys as they are', () => {
  setLang('es'); assert.equal(t('sel.count', { n: 3 }), 'Seleccionadas: 3')
  setLang('ru'); assert.equal(t('sel.count', { n: 3 }), 'Выбрано: 3')
  assert.equal(t('no.such.key'), 'no.such.key')
})
