// Client state shared by the views.
import { api } from './api.js'
import * as R from './shared/rules.js'

export const S = {
  items: [], byId: new Map(),
  catalogo: { ubicacion: [], categoria: [], tipo: [] }, settings: {}, clases: new Map(),
  selected: new Set(),                       // ids of the pieces ticked in the inventory
  user: localStorage.getItem('inv_user') || '',
  inv: { q: '', estado: '', ubicacion: '', categoria: '', tipo: '', flag: '', sort: 'pieza_id', dir: 1, page: 0 },
  draft: null,                               // unsaved guide being edited
  rerender: () => {},
}

export const claseDe = u => S.clases.get(u) ?? R.guessClase(u)
export const lugares = () => S.catalogo.ubicacion.filter(u => u.clase !== 'PENDIENTE').map(u => u.valor)

export async function loadMeta() {
  const m = await api.get('/api/meta')
  S.catalogo = m.catalogo; S.settings = m.settings
  S.clases = new Map(m.catalogo.ubicacion.map(u => [u.valor, u.clase]))
}
export async function loadItems() {
  const r = await api.get('/api/items')
  S.items = r.items; S.byId = new Map(r.items.map(i => [i.id, i]))
  for (const id of [...S.selected]) if (!S.byId.has(id)) S.selected.delete(id)
}
export const reload = () => Promise.all([loadMeta(), loadItems()])
export function go(hash) { if (location.hash === hash) S.rerender(); else location.hash = hash }
