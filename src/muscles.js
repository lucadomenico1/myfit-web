import { EXERCISES } from './exercises.js'

// Stessi gruppi e distretti dell'app Android
export const GROUPS = [
  ['Petto', ['Petto alto', 'Petto medio']],
  ['Schiena', ['Gran dorsale', 'Dorso alto', 'Trapezi', 'Lombari']],
  ['Spalle', ['Deltoide anteriore', 'Deltoide laterale', 'Deltoide posteriore']],
  ['Bicipiti', ['Bicipiti']], ['Tricipiti', ['Tricipiti']], ['Avambracci', ['Avambracci']],
  ['Quadricipiti', ['Quadricipiti']], ['Femorali', ['Femorali']],
  ['Glutei', ['Grande gluteo', 'Medio gluteo']], ['Adduttori', ['Adduttori']],
  ['Polpacci', ['Polpacci']], ['Addome', ['Retto addominale', 'Obliqui']],
  ['Cardio', ['Cardio']]
]

export const groupOf = m => (GROUPS.find(([, parts]) => parts.includes(m)) || [m])[0]

/** Esercizi di serie + quelli creati dall'utente */
export function allExercises(custom = []) {
  const map = new Map()
  EXERCISES.forEach(e => map.set(e.n, e))
  custom.forEach(e => map.set(e.n, e))
  return [...map.values()].sort((a, b) => a.n.localeCompare(b.n, 'it'))
}

export function findExercise(name, custom = []) {
  return custom.find(e => e.n === name) || EXERCISES.find(e => e.n === name) || { n: name, p: '', s: [], t: 'S' }
}

// Serie consigliate rispetto all'obiettivo generale (stessi fattori dell'app Android)
const TARGET_FACTOR = {
  'Schiena': 1.5,
  'Petto alto': 0.4, 'Petto medio': 0.6,
  'Gran dorsale': 0.6, 'Dorso alto': 0.6, 'Trapezi': 0.4, 'Lombari': 0.3,
  'Deltoide anteriore': 0.3, 'Deltoide laterale': 0.6, 'Deltoide posteriore': 0.5,
  'Grande gluteo': 0.7, 'Medio gluteo': 0.4,
  'Adduttori': 0.5,
  'Retto addominale': 0.6, 'Obliqui': 0.4
}
export function targetFor(muscle, t) {
  const f = TARGET_FACTOR[muscle]
  if (!f) return t
  return { min: Math.max(1, Math.floor(t.min * f)), max: Math.max(2, Math.floor(t.max * f)) }
}
export function volumeColor(sets, t, muscle) {
  const x = targetFor(muscle, t)
  return sets < x.min ? '#F59E0B' : sets > x.max ? '#E5484D' : '#22C55E'
}

export const SHORT = {
  'Deltoide anteriore': 'Anteriore', 'Deltoide laterale': 'Laterale', 'Deltoide posteriore': 'Posteriore',
  'Petto alto': 'Alto', 'Petto medio': 'Medio', 'Grande gluteo': 'Grande', 'Medio gluteo': 'Medio',
  'Retto addominale': 'Retto', 'Obliqui': 'Obliqui'
}

/** Serie per gruppo e per distretto: principale = 1, secondario = 0,5 (un gruppo conta una volta per serie) */
export function setsPerMuscle(workouts, custom, fromMs, toMs) {
  const groups = {}, parts = {}
  workouts.forEach(w => {
    if (!w.end || w.start < fromMs || w.start >= toMs) return
    w.exercises.forEach(e => {
      const ex = findExercise(e.name, custom)
      if (ex.t === 'C' || !ex.p) return
      const n = e.sets.filter(s => s.done && s.type !== 'W').length
      if (!n) return
      const share = {}
      ex.s.forEach(m => { share[groupOf(m)] = 0.5 })
      share[groupOf(ex.p)] = 1
      Object.entries(share).forEach(([g, v]) => { groups[g] = (groups[g] || 0) + v * n })
      parts[ex.p] = (parts[ex.p] || 0) + n
      ex.s.forEach(m => { if (m !== ex.p) parts[m] = (parts[m] || 0) + 0.5 * n })
    })
  })
  return { groups, parts }
}
