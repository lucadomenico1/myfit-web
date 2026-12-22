import { useEffect, useState } from 'preact/hooks'
import { sb } from './supabase.js'

// ---------------------------------------------------------------------
// Dati personali (schede, allenamenti, impostazioni): salvati sul telefono
// e copiati su Supabase (bucket privato backups/<id>/web-state.json) per non perderli.
// ---------------------------------------------------------------------

const KEY = 'myfit_web_state_v1'
const empty = () => ({
  templates: [], workouts: [], active: null, custom: [], updatedAt: 0,
  settings: { rest: 90, sound: true, exRest: {}, targets: { min: 10, max: 20 }, deloadDismissed: null },
  plan: {}, // giorno della settimana (1 = lunedì) -> id scheda
  diet: { days: {}, goals: null, waterGoal: 2500, profile: null, foods: [], recent: [], savedMeals: [], recipes: [], checkinDismissed: null },
  body: { metrics: {}, photos: [] }
})

let state = load()
let userId = null
const listeners = new Set()
let pushTimer = null
export let syncStatus = 'idle'

/** Unisce i dati salvati con i valori predefiniti (per i campi aggiunti nelle versioni nuove) */
function withDefaults(saved) {
  const e = empty()
  const o = { ...e, ...(saved || {}) }
  o.settings = { ...e.settings, ...(saved?.settings || {}) }
  o.diet = { ...e.diet, ...(saved?.diet || {}) }
  o.body = { ...e.body, ...(saved?.body || {}) }
  o.plan = saved?.plan || {}
  return o
}
function load() {
  try { return withDefaults(JSON.parse(localStorage.getItem(KEY) || '{}')) } catch { return empty() }
}

export function getState() { return state }

/** Aggiorna lo stato: fn riceve una copia e la modifica */
export function update(fn) {
  const next = structuredClone(state)
  fn(next)
  next.updatedAt = Date.now()
  state = next
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch {}
  listeners.forEach(l => l(state))
  schedulePush()
}

export function useAppState() {
  const [s, set] = useState(state)
  useEffect(() => { listeners.add(set); return () => listeners.delete(set) }, [])
  return s
}

function schedulePush() {
  if (!userId) return
  clearTimeout(pushTimer)
  pushTimer = setTimeout(push, 1500)
}

async function push() {
  if (!userId) return
  syncStatus = 'saving'
  const blob = new Blob([JSON.stringify(state)], { type: 'application/json' })
  const { error } = await sb.storage.from('backups').upload(`${userId}/web-state.json`, blob, { upsert: true, contentType: 'application/json' })
  syncStatus = error ? 'error' : 'saved'
}

/** All'accesso: tiene la versione più recente tra telefono e cloud */
export async function syncOnLogin(uid) {
  userId = uid
  let remote = null
  const { data, error } = await sb.storage.from('backups').download(`${uid}/web-state.json`)
  if (data) { try { remote = JSON.parse(await data.text()) } catch {} }
  else if (error && !/not.?found|404|400/i.test(String(error.message || error.statusCode || ''))) { syncStatus = 'error'; return }
  if (remote && (remote.updatedAt || 0) > (state.updatedAt || 0)) {
    state = withDefaults(remote)
    try { localStorage.setItem(KEY, JSON.stringify(state)) } catch {}
    listeners.forEach(l => l(state))
  } else if (state.updatedAt) {
    await push()
  }
}

export function onLogout() {
  userId = null
  state = empty()
  try { localStorage.removeItem(KEY) } catch {}
  listeners.forEach(l => l(state))
}

// Salva subito quando l'app va in background
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && userId) { clearTimeout(pushTimer); push() } })

// ---------------------------------------------------------------------
// Utilità
// ---------------------------------------------------------------------

export const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36)

/** Massimale stimato (Epley) */
export const e1rm = (kg, reps) => (!kg || !reps) ? 0 : reps <= 1 ? kg : kg * (1 + reps / 30)

export const num = s => {
  if (s === '' || s == null) return null
  const v = parseFloat(String(s).replace(',', '.'))
  return isNaN(v) ? null : v
}

export const fmt = (v, d = 1) => {
  if (v == null || isNaN(v)) return '–'
  const s = v.toFixed(d).replace('.', ',')
  return d > 0 ? s.replace(/,?0+$/, '') : s
}

export const fmtInt = v => Math.round(v || 0).toLocaleString('it-IT')

export const restText = s => s % 60 === 0 ? `${s / 60} min` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export function timeAgo(iso) {
  const d = (Date.now() - new Date(iso).getTime()) / 1000
  if (d < 60) return 'ora'
  if (d < 3600) return `${Math.floor(d / 60)} min fa`
  if (d < 86400) return `${Math.floor(d / 3600)} h fa`
  if (d < 7 * 86400) return `${Math.floor(d / 86400)} g fa`
  return new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })
}

export const dateLabel = ms => new Date(ms).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })

/** Serie completate (riscaldamento escluso) */
export const doneSets = ex => ex.sets.filter(s => s.done && s.type !== 'W')

/** Ultima volta che hai fatto un esercizio (per la colonna "precedente") */
export function previousSets(workouts, name, beforeMs = Infinity) {
  const w = workouts.filter(w => w.end && w.start < beforeMs).sort((a, b) => b.start - a.start)
    .find(w => w.exercises.some(e => e.name === name && doneSets(e).length))
  return w ? doneSets(w.exercises.find(e => e.name === name)) : []
}

// ---------------------------------------------------------------------
// Date (giorni come "AAAA-MM-GG" in ora locale)
// ---------------------------------------------------------------------

const pad = n => String(n).padStart(2, '0')
export const dayKey = (d = new Date()) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
export const keyDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (k, n) => { const d = keyDate(k); d.setDate(d.getDate() + n); return dayKey(d) }
/** Lunedì della settimana del giorno indicato */
export const mondayKey = (k = dayKey()) => { const d = keyDate(k); const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); return dayKey(d) }
export const weekday = k => ((keyDate(k).getDay() + 6) % 7) + 1 // 1 = lunedì
export const daysBetween = (a, b) => Math.round((keyDate(b) - keyDate(a)) / 86400000)
export const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom']
export const keyLabel = (k, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => keyDate(k).toLocaleDateString('it-IT', opts)

/** Scarica o condivide un file (su iPhone apre il menu Condividi) */
export async function saveFile(name, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type })
  const file = new File([blob], name, { type })
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return } catch (e) { if (e?.name === 'AbortError') return }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

/** Sostituisce tutti i dati (ripristino da backup) */
export function replaceAll(data) {
  state = withDefaults(data)
  state.updatedAt = Date.now()
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch {}
  listeners.forEach(l => l(state))
  schedulePush()
}
