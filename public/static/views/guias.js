import { S, reload, claseDe, lugares, go } from '../state.js'
import { api } from '../api.js'
import { t } from '../i18n.js'
import { h, fill, sel, field, modal, toast, formError, once, confirmBox, fmtQty, fmtDate, fmtTs, guiaBadge, todayLocal } from '../ui.js'
import * as R from '../shared/rules.js'

const HEAD = ['origen', 'destino', 'estado_destino', 'motivo', 'fecha_emision', 'fecha_inicio', 'fecha_fin', 'punto_partida', 'punto_llegada', 'dest_nombre', 'dest_ruc', 'transp_nombre', 'transp_ruc', 'transp_placa', 'observaciones']
const MOTIVOS = ['Traslado a pozo', 'Retorno a base', 'Envío a taller / reparación', 'Traslado entre bodegas']

// ---------------------------------------------------------------- list

export async function guiasList() {
  const { guias } = await api.get('/api/guias')
  const rows = guias.map(g => h('tr', { class: 'click', onclick: () => go(`#/guias/${g.id}`) },
    h('td', { class: 'nowrap' }, g.numero ? h('b', null, g.numero) : h('span', { class: 'mut' }, t('g.nonumber'))),
    h('td', null, guiaBadge(g.status)),
    h('td', { class: 'nowrap' }, fmtDate(g.fecha_emision)),
    h('td', null, `${g.origen} → ${g.destino || '—'}`),
    h('td', null, g.motivo || ''),
    h('td', { class: 'num' }, g.lineas),
    h('td', null, [g.transp_nombre, g.transp_placa].filter(Boolean).join(' · ')),
    h('td', { class: 'nowrap' }, g.fecha_recepcion ? fmtDate(g.fecha_recepcion) : '')))
  return h('div', null,
    h('div', { class: 'row', style: 'margin-bottom:12px' }, h('h1', { class: 'grow', style: 'margin:0' }, t('nav.guias')),
      h('button', { class: 'pri', onclick: () => { S.draft = null; go('#/guias/nueva') } }, '+ ' + t('g.new'))),
    h('div', { class: 'msg info' }, t('g.list.hint')),
    guias.length
      ? h('div', { class: 'tblwrap' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, t('f.numero')), h('th', null, t('g.status')), h('th', null, t('f.fecha_emision')), h('th', null, t('g.route')), h('th', null, t('g.motivo')),
          h('th', { class: 'num' }, t('g.lines')), h('th', null, t('f.transp_nombre')), h('th', null, t('g.received')))),
        h('tbody', null, rows)))
      : h('div', { class: 'card empty' }, t('g.none')))
}

// ---------------------------------------------------------------- draft editor

export async function guiaNew() {
  await reload()
  return editor(null, S.draft || { guia: {}, lineas: [] })
}

export async function guiaView(id) {
  const [g] = await Promise.all([api.get(`/api/guias/${id}`), reload()])
  if (g.guia.status === 'BORRADOR') return editor(g.guia, { guia: g.guia, lineas: g.lineas.map(l => ({ item_id: l.item_id, cantidad: l.cantidad, pieza_id: l.pieza_id, componente: l.componente, unidad: l.unidad })) })
  return docView(g)
}

function editor(saved, init) {
  const g = Object.fromEntries(HEAD.map(k => [k, init.guia[k] ?? '']))
  if (!g.fecha_emision) g.fecha_emision = todayLocal()
  let lineas = init.lineas.map(l => ({ ...l }))
  let origen = g.origen
  const P = lugares()
  const MANUAL = '__manual__' // last option of the destination list: type a place that is not in the catalogue yet
  const inp = (k, attrs = {}) => h('input', { value: g[k], ...attrs })
  const F = {
    origen: field(t('f.origen') + ' *', sel(P, g.origen, {}, '—')),
    destino: field(t('f.destino') + ' *', sel([...P, [MANUAL, t('g.dest.manual')]], g.destino, {}, '—')),
    destino_nuevo: field(t('f.destino_nuevo') + ' *', h('input', { maxlength: 80 })),
    destino_clase: field(t('f.destino_clase') + ' *', sel([['POZO', t('clase.POZO')], ['BASE', t('clase.BASE')]], 'POZO')),
    estado_destino: field(t('f.estado_destino'), h('select')),
    motivo: field(t('g.motivo') + ' *', inp('motivo', { maxlength: 120, list: 'motivos' })),
    fecha_emision: field(t('f.fecha_emision') + ' *', inp('fecha_emision', { type: 'date' })),
    fecha_inicio: field(t('f.fecha_inicio'), inp('fecha_inicio', { type: 'date' })),
    fecha_fin: field(t('f.fecha_fin'), inp('fecha_fin', { type: 'date' })),
    punto_partida: field(t('f.punto_partida'), inp('punto_partida', { maxlength: 200 })),
    punto_llegada: field(t('f.punto_llegada'), inp('punto_llegada', { maxlength: 200 })),
    dest_nombre: field(t('f.dest_nombre'), inp('dest_nombre', { maxlength: 200 })),
    dest_ruc: field(t('f.dest_ruc'), inp('dest_ruc', { maxlength: 20 })),
    transp_nombre: field(t('f.transp_nombre') + ' *', inp('transp_nombre', { maxlength: 200 })),
    transp_ruc: field(t('f.transp_ruc'), inp('transp_ruc', { maxlength: 20 })),
    transp_placa: field(t('f.transp_placa') + ' *', inp('transp_placa', { maxlength: 20 })),
    observaciones: field(t('f.observaciones'), h('textarea', { maxlength: 1000 }, g.observaciones), 'wide'),
  }

  const manual = () => F.destino.ctl.value === MANUAL
  const typed = () => R.cleanText(F.destino_nuevo.ctl.value)
  // a typed name that is already in the catalogue (whatever the case or spacing) is that place, not a new one
  const knownPlace = v => { const k = R.piezaKey(v); return k ? S.catalogo.ubicacion.find(u => R.piezaKey(u.valor) === k) : null }
  function destClase() {
    if (!manual()) return F.destino.ctl.value ? claseDe(F.destino.ctl.value) : null
    if (!typed()) return null
    const k = knownPlace(typed())
    return k ? k.clase : F.destino_clase.ctl.value
  }
  function fillEstado() {
    const opts = R.estadosDestino(destClase())
    const cur = F.estado_destino.ctl.value || g.estado_destino
    fill(F.estado_destino.ctl, h('option', { value: '' }, t('g.estado.later')), opts.map(o => h('option', { value: o }, o)))
    F.estado_destino.ctl.value = opts.includes(cur) ? cur : ''
  }
  const hint = h('span')
  F.destino_nuevo.append(hint)
  let claseTouched = false // once the user picked the class, typing no longer changes it
  function syncDest() {
    const m = manual(), v = typed(), k = m && v ? knownPlace(v) : null
    F.destino_nuevo.style.display = m ? '' : 'none'
    F.destino_clase.style.display = m && !k ? '' : 'none'
    if (m && v && !k && !claseTouched) F.destino_clase.ctl.value = R.guessClase(v) === 'BASE' ? 'BASE' : 'POZO'
    hint.textContent = !m || !v ? '' : k ? t('g.dest.exists', { p: k.valor }) : t('g.dest.new')
    fillEstado()
  }
  F.destino.ctl.addEventListener('change', () => { syncDest(); if (manual()) F.destino_nuevo.ctl.focus() })
  F.destino_nuevo.ctl.addEventListener('input', syncDest)
  F.destino_clase.ctl.addEventListener('change', () => { claseTouched = true; fillEstado() })
  syncDest()

  F.origen.ctl.addEventListener('change', async e => {
    const nv = e.target.value
    if (lineas.length && nv !== origen) {
      e.target.value = origen // keep the old place until the user confirms
      if (!(await confirmBox(t('g.origin.title'), t('g.origin.text', { n: lineas.length }), t('g.origin.ok'), 'bad'))) return
      lineas = []
      e.target.value = nv
    }
    origen = nv
    drawLines(); drawPick()
  })

  const linesBox = h('div'), pick = h('div'), box = h('div')
  const search = h('input', { type: 'search', class: 'grow', placeholder: t('g.add.ph'), 'aria-label': t('g.add.ph'), oninput: () => drawPick() })

  function lineState(l) {
    const it = S.byId.get(l.item_id)
    if (!it) return { it, prob: 'no_existe' }
    if (it.guia_abierta_id) return { it, prob: 'pieza_en_transito' }
    if (it.ubicacion !== origen) return { it, prob: 'no_esta_en_origen' }
    const q = R.parseNum(l.cantidad)
    if (q === null || Number.isNaN(q) || q <= 0) return { it, qprob: 'cantidad_invalida' }
    if (it.unidad === 'Unidad' && !Number.isInteger(q)) return { it, qprob: 'unidad_entera' }
    if (R.roundQty(q) > it.cantidad) return { it, qprob: 'cantidad_excede' }
    return { it, q, partial: R.roundQty(q) < it.cantidad }
  }

  function drawLines() {
    const tot = {}
    const rows = lineas.map((l, i) => {
      const { it, prob, qprob, q, partial } = lineState(l)
      if (q) tot[it.unidad] = (tot[it.unidad] || 0) + q
      const qty = h('input', { value: l.cantidad, inputmode: 'decimal', class: qprob ? 'err' : '', style: 'width:110px;text-align:right', 'aria-label': t('f.cantidad'),
        onchange: e => { l.cantidad = e.target.value; drawLines() } })
      return h('tr', null,
        h('td', { class: 'num' }, i + 1),
        h('td', { class: 'nowrap' }, h('b', null, it ? it.pieza_id : l.pieza_id || `#${l.item_id}`)),
        h('td', null, it ? it.componente : l.componente || '',
          prob ? h('div', { class: 'flag bad' }, '⚠ ' + t('e.' + prob)) : null,
          qprob ? h('div', { class: 'flag bad' }, '⚠ ' + t('e.' + qprob)) : null,
          partial ? h('div', { class: 'flag' }, t('g.partial', { r: fmtQty(R.roundQty(it.cantidad - q)), u: it.unidad })) : null),
        h('td', null, it ? it.estado : ''),
        h('td', { class: 'num' }, it ? `${fmtQty(it.cantidad)} ${it.unidad}` : ''),
        h('td', { class: 'num' }, qty),
        h('td', null, h('button', { class: 'link', title: t('g.remove'), 'aria-label': t('g.remove'), onclick: () => { lineas.splice(i, 1); drawLines(); drawPick() } }, '✕')))
    })
    fill(linesBox, lineas.length
      ? h('div', { class: 'tblwrap' }, h('table', null,
        h('thead', null, h('tr', null, h('th', { class: 'num' }, '#'), h('th', null, t('f.pieza_id')), h('th', null, t('f.componente')), h('th', null, t('f.estado')),
          h('th', { class: 'num' }, t('g.available')), h('th', { class: 'num' }, t('g.qty.send')), h('th'))),
        h('tbody', null, rows),
        h('tfoot', null, h('tr', null, h('td', { colspan: 5 }, t('g.total', { n: lineas.length })), h('td', { class: 'num', colspan: 2 }, Object.entries(tot).map(([u, n]) => `${fmtQty(n)} ${u}`).join(' · '))))))
      : h('div', { class: 'empty' }, t('g.nolines')))
  }

  function drawPick() {
    const q = R.cleanText(search.value)
    if (!origen) { fill(pick, h('div', { class: 'small mut' }, t('g.add.noorigin'))); return }
    if (!q) { fill(pick); return }
    const qk = R.piezaKey(q), ql = q.toLowerCase(), inList = new Set(lineas.map(l => l.item_id))
    const found = S.items.filter(i => i.ubicacion === origen && !i.guia_abierta_id && i.cantidad > 0 && !inList.has(i.id)
      && (R.piezaKey(i.pieza_id).includes(qk) || R.piezaKey(i.serial).includes(qk) || i.componente.toLowerCase().includes(ql)))
    const addIt = i => { lineas.push({ item_id: i.id, cantidad: i.cantidad }); drawLines(); drawPick() }
    fill(pick, found.length
      ? h('div', { class: 'pick' }, found.slice(0, 30).map(i => h('div', { role: 'button', tabindex: 0, onclick: () => addIt(i), onkeydown: e => { if (e.key === 'Enter') addIt(i) } },
        h('b', null, i.pieza_id), ' — ', i.componente, ' ', h('span', { class: 'small mut' }, `${fmtQty(i.cantidad)} ${i.unidad} · ${i.estado}`))),
      found.length > 30 ? h('div', { class: 'small mut' }, `… +${found.length - 30}`) : null)
      : h('div', { class: 'small mut' }, t('g.add.none', { p: origen })))
  }

  const collect = () => {
    const guia = Object.fromEntries(HEAD.map(k => [k, F[k].ctl.value]))
    if (manual()) { guia.destino = F.destino_nuevo.ctl.value; guia.destino_clase = F.destino_clase.ctl.value }
    return { guia, lineas: lineas.map(l => ({ item_id: l.item_id, cantidad: R.parseNum(l.cantidad) })), usuario: S.user }
  }
  // in manual mode an error about the destination belongs to the typed name, not to the list
  const fail = e => {
    if (manual() && e.code === 'validacion' && Array.isArray(e.detail)) e = { code: e.code, detail: e.detail.map(x => (x.field === 'destino' ? { ...x, field: 'destino_nuevo' } : x)) }
    formError(e, F, box)
  }
  // Once a save went through, this editor is stale (the page is re-opened from the server copy):
  // ignore further clicks so a quick second click cannot create a second draft.
  let gone = false
  async function save() {
    const r = saved ? await api.put(`/api/guias/${saved.id}`, { ...collect(), rev: saved.rev }) : await api.post('/api/guias', collect())
    gone = true
    S.draft = null; S.selected.clear()
    return r
  }
  const onSave = once(async () => {
    if (gone) return
    try { const r = await save(); toast(t('g.saved'), 'ok'); go(`#/guias/${r.guia.id}`) } catch (e) { fail(e) }
  })
  const onIssue = once(async () => {
    if (gone) return
    try { const r = await save(); openIssue(r, () => go(`#/guias/${r.guia.id}`)) } catch (e) { fail(e) }
  })
  const onDelete = once(async () => {
    if (gone) return
    if (!(await confirmBox(t('g.delete'), t('g.delete.text'), t('g.delete'), 'bad'))) return
    try { await api.del(`/api/guias/${saved.id}`, { rev: saved.rev }); toast(t('g.deleted'), 'ok'); go('#/guias') } catch (e) { formError(e, F, box) }
  })

  drawLines(); drawPick()
  return h('div', null,
    h('div', { class: 'row', style: 'margin-bottom:12px' }, h('h1', { class: 'grow', style: 'margin:0' }, saved ? t('g.draft') : t('g.new')), h('a', { href: '#/guias' }, '← ' + t('nav.guias'))),
    h('div', { class: 'msg info' }, t('g.editor.hint')),
    h('div', { class: 'card' }, h('div', { class: 'form' }, Object.values(F)), h('datalist', { id: 'motivos' }, MOTIVOS.map(m => h('option', { value: m })))),
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, t('g.lines')), linesBox,
      h('div', { class: 'row', style: 'margin-top:12px' }, h('span', { class: 'small mut' }, t('g.add')), search), pick),
    box,
    h('div', { class: 'row end' },
      saved ? h('button', { class: 'bad', onclick: onDelete }, t('g.delete')) : null,
      h('button', { onclick: onSave }, t('g.save')),
      h('button', { class: 'pri', onclick: onIssue }, t('g.issue') + ' →')))
}

function openIssue(g, done) {
  const s = S.settings
  const auto = R.formatGuiaNumero(s.guia_estab, s.guia_pto, Number(s.guia_next), s.guia_digitos)
  const F = { numero: field(t('g.issue.manual'), h('input', { placeholder: auto, maxlength: 20 })) }
  const box = h('div')
  const run = once(async close => {
    try {
      const r = await api.post(`/api/guias/${g.guia.id}/emitir`, { rev: g.guia.rev, numero: F.numero.ctl.value, usuario: S.user })
      toast(t('g.issued', { n: r.guia.numero }), 'ok'); close()
    } catch (e) { formError(e, F, box) }
  })
  modal({ title: t('g.issue'), size: 'sm', onClose: done,
    body: h('div', null,
      h('div', { class: 'msg warn' }, t('g.issue.warn', { n: g.lineas.length, o: g.guia.origen, d: g.guia.destino })),
      h('p', null, t('g.issue.auto'), ' ', h('b', { class: 'mono' }, auto)), F.numero, box),
    actions: [{ label: t('cancel'), fn: c => c() }, { label: t('g.issue.ok'), cls: 'pri', fn: run }] })
}

// ---------------------------------------------------------------- issued guide: document, reception, annulment

const dmy = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')
const qes = n => n.toLocaleString('es-EC', { maximumFractionDigits: 4 })

/** The printed form. Its wording is fixed in Spanish whatever the interface language is. */
function doc(g, lineas) {
  const s = S.settings
  const cell = (label, value, cls = '') => h('div', { class: cls }, h('span', { class: 'lb' }, label), value || '\u00a0')
  const tot = {}
  for (const l of lineas) tot[l.unidad] = (tot[l.unidad] || 0) + l.cantidad
  return h('div', { class: 'doc' },
    g.status === 'ANULADA' ? h('div', { class: 'stamp' }, 'ANULADA') : null,
    h('div', { class: 'dh' },
      h('div', null, h('div', { class: 'co' }, s.empresa_nombre || '—'), s.empresa_ruc ? h('div', null, 'RUC: ', s.empresa_ruc) : null, s.empresa_direccion ? h('div', null, s.empresa_direccion) : null),
      h('div', { class: 'no' }, h('b', null, 'GUÍA DE REMISIÓN'), h('div', { class: 'n' }, 'Nº ', g.numero))),
    h('div', { class: 'grid' },
      cell('Fecha de emisión', dmy(g.fecha_emision)), cell('Motivo del traslado', g.motivo),
      cell('Fecha de inicio del traslado', dmy(g.fecha_inicio)), cell('Fecha de fin del traslado', dmy(g.fecha_fin)),
      cell('Origen', g.origen), cell('Destino', g.destino),
      cell('Punto de partida', g.punto_partida), cell('Punto de llegada', g.punto_llegada),
      cell('Destinatario', g.dest_nombre), cell('RUC / CI del destinatario', g.dest_ruc),
      cell('Transportista', g.transp_nombre), cell('RUC / CI del transportista · Placa', [g.transp_ruc, g.transp_placa].filter(Boolean).join(' · '))),
    h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Nº'), h('th', null, 'ID pieza'), h('th', null, 'Serial'), h('th', null, 'Descripción'), h('th', null, 'Unidad'), h('th', null, 'Cantidad'))),
      h('tbody', null, lineas.map((l, i) => h('tr', null, h('td', { class: 'num' }, i + 1), h('td', { class: 'nowrap' }, l.pieza_id), h('td', { class: 'nowrap' }, l.serial), h('td', null, l.componente), h('td', null, l.unidad), h('td', { class: 'num' }, qes(l.cantidad))))),
      h('tfoot', null, h('tr', null, h('td', { colspan: 4 }, `Total de ítems: ${lineas.length}`), h('td', { colspan: 2, class: 'num' }, Object.entries(tot).map(([u, n]) => `${qes(n)} ${u}`).join(' · '))))),
    g.observaciones ? h('p', null, h('b', null, 'Observaciones: '), g.observaciones) : null,
    g.status === 'RECIBIDA' ? h('p', null, h('b', null, 'Recibido: '), `${dmy(g.fecha_recepcion)} — ${g.estado_destino}${g.nota_recepcion ? ' — ' + g.nota_recepcion : ''}`) : null,
    h('div', { class: 'sign' }, h('div', null, 'Entregado por'), h('div', null, 'Transportista'), h('div', null, 'Recibido por')),
    h('div', { class: 'foot' }, h('span', null, 'Documento interno de control de inventario'), h('span', null, g.usuario ? `Emitido por: ${g.usuario}` : '')))
}

function docView({ guia: g, lineas }) {
  document.title = `Guia_${g.numero}`
  const emitida = g.status === 'EMITIDA'
  return h('div', null,
    h('div', { class: 'noprint' },
      h('div', { class: 'row', style: 'margin-bottom:12px' },
        h('h1', { class: 'grow', style: 'margin:0' }, `${t('g.title')} ${g.numero} `, guiaBadge(g.status)),
        h('a', { href: '#/guias' }, '← ' + t('nav.guias'))),
      emitida ? h('div', { class: 'msg warn' }, t('g.transit.hint', { n: lineas.length, o: g.origen, d: g.destino })) : null,
      g.status === 'RECIBIDA' ? h('div', { class: 'msg info' }, t('g.received.hint', { f: fmtDate(g.fecha_recepcion), d: g.destino, e: g.estado_destino })) : null,
      g.status === 'ANULADA' ? h('div', { class: 'msg bad' }, t('g.annulled.hint'), ' ', g.motivo_anulacion || '') : null,
      !S.settings.empresa_nombre ? h('div', { class: 'msg info' }, t('g.nocompany'), ' ', h('a', { href: '#/ajustes' }, t('nav.ajustes'))) : null,
      h('div', { class: 'row end', style: 'margin-bottom:12px' },
        h('span', { class: 'small mut grow' }, `${t('g.updated')}: ${fmtTs(g.updated_at)}`),
        emitida ? h('button', { class: 'bad', onclick: () => openAnnul(g) }, t('g.annul')) : null,
        h('button', { onclick: () => window.print() }, t('g.print')),
        emitida ? h('button', { class: 'pri', onclick: () => openReceive(g) }, t('g.receive')) : null)),
    doc(g, lineas))
}

function openReceive(g) {
  const opts = R.estadosDestino(claseDe(g.destino))
  const F = {
    fecha: field(t('g.receive.date') + ' *', h('input', { type: 'date', value: todayLocal() < g.fecha_emision ? g.fecha_emision : todayLocal(), min: g.fecha_emision })),
    estado: field(t('f.estado_destino') + ' *', sel(opts, opts.includes(g.estado_destino) ? g.estado_destino : opts[0])),
    nota: field(t('f.nota'), h('input', { maxlength: 500 }), 'wide'),
  }
  const box = h('div')
  const run = once(async close => {
    try {
      await api.post(`/api/guias/${g.id}/recibir`, { rev: g.rev, fecha: F.fecha.ctl.value, estado: F.estado.ctl.value, nota: F.nota.ctl.value, usuario: S.user })
      toast(t('g.received.done'), 'ok'); close(); S.rerender()
    } catch (e) { formError(e, F, box) }
  })
  modal({ title: `${t('g.receive')}: ${g.numero}`, size: 'sm', body: h('div', null, h('div', { class: 'msg info' }, t('g.receive.text', { d: g.destino })), h('div', { class: 'form' }, Object.values(F)), box),
    actions: [{ label: t('cancel'), fn: c => c() }, { label: t('g.receive'), cls: 'pri', fn: run }] })
}

function openAnnul(g) {
  const F = { motivo: field(t('f.motivo') + ' *', h('textarea', { maxlength: 500 })) }
  const box = h('div')
  const run = once(async close => {
    try {
      await api.post(`/api/guias/${g.id}/anular`, { rev: g.rev, motivo: F.motivo.ctl.value, usuario: S.user })
      toast(t('g.annulled.done'), 'ok'); close(); S.rerender()
    } catch (e) { formError(e, F, box) }
  })
  modal({ title: `${t('g.annul')}: ${g.numero}`, size: 'sm', body: h('div', null, h('div', { class: 'msg warn' }, t('g.annul.text', { o: g.origen })), F.motivo, box),
    actions: [{ label: t('cancel'), fn: c => c() }, { label: t('g.annul'), cls: 'bad', fn: run }] })
}
