import { FOODS } from './foods.js'

// Alimento: { n, b?, k, p, c, f, fi, su, sa, na, sn?, sg?, code?, src } — valori per 100 g
export const NUTRIENTS = ['k', 'p', 'c', 'f', 'fi', 'su', 'sa', 'na']
export const MEALS = ['Colazione', 'Pranzo', 'Cena', 'Spuntini']

/** Valori per i grammi indicati */
export function scale(food, grams) {
  const o = {}
  NUTRIENTS.forEach(k => { o[k] = (food[k] || 0) * grams / 100 })
  return o
}
export function per100(food) {
  const o = {}
  NUTRIENTS.forEach(k => { o[k] = food[k] || 0 })
  return o
}

export function totals(entries) {
  const t = Object.fromEntries(NUTRIENTS.map(k => [k, 0]))
  entries.forEach(e => NUTRIENTS.forEach(k => { t[k] += e[k] || 0 }))
  return t
}

const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Cerca tra alimenti personali e offline: prima quelli che iniziano con il testo */
export function searchFoods(q, custom = []) {
  const all = [...custom, ...FOODS]
  const n = norm(q.trim())
  if (!n) return []
  const words = n.split(/\s+/)
  return all.filter(f => { const x = norm(f.n + ' ' + (f.b || '')); return words.every(w => x.includes(w)) })
    .sort((a, b) => (norm(b.n).startsWith(n) ? 1 : 0) - (norm(a.n).startsWith(n) ? 1 : 0) || a.n.length - b.n.length)
    .slice(0, 60)
}

export function findFood(name, custom = []) {
  return custom.find(f => f.n === name) || FOODS.find(f => f.n === name)
}

// ---------------------------------------------------------------------
// Open Food Facts (stessi campi dell'app Android)
// ---------------------------------------------------------------------

const FIELDS = 'code,product_name,product_name_it,brands,nutriments,serving_quantity,serving_size'

function parseOff(p) {
  const n = p?.nutriments
  if (!n) return null
  const name = (p.product_name_it || p.product_name || '').trim()
  if (!name) return null
  let k = Number(n['energy-kcal_100g'])
  if (!isFinite(k) || n['energy-kcal_100g'] == null) {
    const kj = Number(n['energy_100g'])
    if (!isFinite(kj) || n['energy_100g'] == null) return null
    k = kj / 4.184
  }
  const g = key => { const v = Number(n[key]); return isFinite(v) ? v : 0 }
  const sq = Number(String(p.serving_quantity ?? '').replace(',', '.'))
  let sn = String(p.serving_size || '').split('(')[0].trim().replace(/^[0-9.,]+\s*/, '').trim()
  if (!sn || /^(g|gr|grammi|ml)$/i.test(sn)) sn = 'porzione'
  const hasServing = isFinite(sq) && sq > 0 && sq < 3000
  return {
    n: name, b: String(p.brands || '').split(',')[0].trim(), k, p: g('proteins_100g'), c: g('carbohydrates_100g'), f: g('fat_100g'),
    fi: g('fiber_100g'), su: g('sugars_100g'), sa: g('saturated-fat_100g'), na: g('sodium_100g') * 1000,
    ...(hasServing ? { sn, sg: sq } : {}), code: p.code || null, src: 'off'
  }
}

export async function offSearch(q) {
  const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=30&lc=it&fields=${FIELDS}`
  const r = await fetch(url)
  if (!r.ok) throw new Error('Open Food Facts non risponde, riprova tra poco')
  const j = await r.json()
  return (j.products || []).map(parseOff).filter(Boolean)
}

export async function offBarcode(code) {
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code.trim())}.json?fields=${FIELDS}`)
  if (r.status === 404) return null
  if (!r.ok) throw new Error('Open Food Facts non risponde, riprova tra poco')
  const j = await r.json()
  return j.status === 1 ? parseOff(j.product) : null
}
