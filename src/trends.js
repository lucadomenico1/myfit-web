import { daysBetween, addDays, dayKey } from './store.js'

// Stessa logica dell'app Android (Trends.kt)
const ALPHA = 0.25
/** points: [{ day: 'AAAA-MM-GG', w }] → tendenza (media mobile esponenziale) */
export function weightTrend(points) {
  const s = [...points].sort((a, b) => a.day < b.day ? -1 : 1)
  if (!s.length) return []
  let trend = s[0].w, last = s[0].day
  return s.map(p => {
    const gap = Math.max(1, daysBetween(last, p.day))
    trend += (1 - Math.pow(1 - ALPHA, gap)) * (p.w - trend)
    last = p.day
    return { day: p.day, w: p.w, trend }
  })
}
export function slopePerDay(points) {
  if (points.length < 4) return null
  const ref = points[0].day
  const xs = points.map(p => daysBetween(ref, p.day)), ys = points.map(p => p.w)
  if (Math.max(...xs) - Math.min(...xs) < 7) return null
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length
  let num = 0, den = 0
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2 })
  return den ? num / den : null
}
export function weeklyRate(points, today = dayKey(), days = 21) {
  const from = addDays(today, -days)
  const r = slopePerDay(points.filter(p => p.day > from))
  return r == null ? null : r * 7
}
export const GOALS = [['Definizione', -500], ['Definizione lenta', -250], ['Mantenimento', 0], ['Massa pulita', 250], ['Massa', 500]]
export const ACTIVITY = [
  ['Sedentario', 'Lavoro da seduto, poco o nessun allenamento', 1.2],
  ['Leggermente attivo', 'Allenamento 1–3 volte a settimana', 1.375],
  ['Moderatamente attivo', 'Allenamento 3–5 volte a settimana', 1.55],
  ['Molto attivo', 'Allenamento intenso 6–7 volte a settimana', 1.725],
  ['Estremamente attivo', 'Lavoro fisico pesante + allenamento quotidiano', 1.9]
]
/** TDEE adattivo: intake = [{ day, kcal }] dei giorni registrati, weights = [{ day, w }] */
export function adaptiveTdee(intake, weights, goalIndex, today = dayKey()) {
  const from = addDays(today, -28)
  const days = intake.filter(d => d.day >= from && d.day < today && d.kcal >= 800)
  const wIn = weights.filter(p => p.day >= from && p.day <= today)
  const status = { loggedDays: days.length, weighIns: wIn.length, result: null }
  if (days.length < 14) return status
  const start = days.map(d => d.day).sort()[0]
  const w = weights.filter(p => p.day >= start && p.day <= today).sort((a, b) => a.day < b.day ? -1 : 1)
  const slope = slopePerDay(w)
  if (slope == null || w.length < 4 || daysBetween(w[0].day, w.at(-1).day) < 10) return status
  const avg = days.reduce((a, d) => a + d.kcal, 0) / days.length
  const tdee = avg - slope * 7700
  if (tdee < 1200 || tdee > 5500 || Math.abs(slope * 7) > 2) return status
  const [goalName, off] = GOALS[goalIndex] || GOALS[2]
  status.result = {
    tdee: Math.round(tdee / 10) * 10, avgIntake: Math.round(avg), weeklyChange: slope * 7,
    suggested: Math.round((tdee + off) / 10) * 10, goalName,
    confidence: days.length >= 21 && w.length >= 8 ? 'alta' : 'media'
  }
  return status
}
export function adjustGoals(g, kcal) {
  return { kcal, protein: g.protein, fat: g.fat, carbs: Math.max(50, Math.round((kcal - g.protein * 4 - g.fat * 9) / 4)) }
}
