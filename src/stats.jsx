import { useMemo, useState } from 'preact/hooks'
import { Icon } from './icons.jsx'
import { Sheet, Empty, Stepper } from './ui.jsx'
import { LineChart, BarChart } from './charts.jsx'
import { useAppState, update, dayKey, keyDate, addDays, mondayKey, keyLabel, e1rm, fmt, fmtInt, doneSets, WEEKDAYS } from './store.js'
import { GROUPS, groupOf, findExercise, setsPerMuscle, targetFor, volumeColor, SHORT } from './muscles.js'
import { BodySection } from './body.jsx'

const DAY = 86400000
const weekStartMs = k => keyDate(k).getTime()

export function ProgressTab({ me }) {
  const [seg, setSeg] = useState('train')
  return (
    <div class="page">
      <div class="head"><h1>Progressi</h1></div>
      <div class="seg">
        <button class={seg === 'train' ? 'on' : ''} onClick={() => setSeg('train')}>Allenamento</button>
        <button class={seg === 'ex' ? 'on' : ''} onClick={() => setSeg('ex')}>Esercizi</button>
        <button class={seg === 'body' ? 'on' : ''} onClick={() => setSeg('body')}>Corpo</button>
      </div>
      {seg === 'train' && <TrainingStats />}
      {seg === 'ex' && <ExerciseStats />}
      {seg === 'body' && <BodySection me={me} />}
    </div>
  )
}

// ---------------------------------------------------------------------
// Allenamento: settimana, volume per muscolo, deload, calendario, mese
// ---------------------------------------------------------------------

function TrainingStats() {
  const s = useAppState()
  const [week, setWeek] = useState(mondayKey())
  const [open, setOpen] = useState(null)
  const [targets, setTargets] = useState(false)
  const done = useMemo(() => s.workouts.filter(w => w.end), [s.workouts])
  const t = s.settings.targets || { min: 10, max: 20 }
  const from = weekStartMs(week), to = from + 7 * DAY
  const vol = useMemo(() => setsPerMuscle(done, s.custom, from, to), [done, s.custom, week])
  const inWeek = (a, b) => done.filter(w => w.start >= a && w.start < b)
  const cur = inWeek(from, to), prev = inWeek(from - 7 * DAY, from)
  const tonnage = ws => ws.reduce((x, w) => x + w.exercises.reduce((y, e) => y + doneSets(e).reduce((z, st) => z + (st.kg || 0) * (st.reps || 0), 0), 0), 0)
  const nSets = ws => ws.reduce((x, w) => x + w.exercises.reduce((y, e) => y + doneSets(e).length, 0), 0)
  const isThis = week === mondayKey()
  const groups = GROUPS.filter(([g]) => g !== 'Cardio')
  const deload = useMemo(() => computeDeload(done), [done])
  const showDeload = deload && s.settings.deloadDismissed !== mondayKey()

  if (!done.length) return <Empty icon="trophy" title="Ancora nessun dato" text="Finisci il primo allenamento per vedere volume, calendario e report." />

  return (
    <div class="stack">
      {showDeload && (
        <div class="card" style="border-color:var(--amber)">
          <div class="row"><span style="font-size:22px">🔋</span><h2 class="grow">Settimana di scarico consigliata</h2></div>
          <p style="margin:8px 0 4px">{deload.reason}. Per una settimana riduci serie e carichi di circa il 40–50%: poi riparti più forte.</p>
          {deload.stalled.length > 0 && <div class="sub">Fermi: {deload.stalled.join(', ')}</div>}
          <button class="btn ghost sm" style="margin-top:10px" onClick={() => update(st => { st.settings.deloadDismissed = mondayKey() })}>Ok, nascondi per questa settimana</button>
        </div>
      )}

      <div class="card">
        <div class="row">
          <button class="icon-btn" onClick={() => setWeek(addDays(week, -7))} aria-label="Settimana precedente"><Icon name="back" /></button>
          <div class="grow center"><b>{isThis ? 'Questa settimana' : `Settimana del ${keyLabel(week, { day: 'numeric', month: 'short' })}`}</b></div>
          <button class="icon-btn" disabled={isThis} style={isThis ? 'opacity:.3' : ''} onClick={() => setWeek(addDays(week, 7))} aria-label="Settimana successiva"><Icon name="chevron" /></button>
        </div>
        <div class="stats">
          <div class="stat"><b>{cur.length}</b><span>Allenamenti {diff(cur.length, prev.length)}</span></div>
          <div class="stat"><b>{nSets(cur)}</b><span>Serie {diff(nSets(cur), nSets(prev))}</span></div>
          <div class="stat"><b>{fmtInt(tonnage(cur))}</b><span>kg {diff(tonnage(cur), tonnage(prev), true)}</span></div>
        </div>
      </div>

      <div class="card">
        <div class="row" style="margin-bottom:6px">
          <h2 class="grow">Volume per muscolo</h2>
          <button class="sub" onClick={() => setTargets(true)}>Obiettivo {t.min}–{t.max} serie</button>
        </div>
        <div class="row small muted" style="gap:12px;margin-bottom:6px">
          <span><Dot c="#F59E0B" /> Poco</span><span><Dot c="#22C55E" /> Giusto</span><span><Dot c="#E5484D" /> Troppo</span>
        </div>
        {groups.map(([g, parts]) => {
          const v = vol.groups[g] || 0
          const tg = targetFor(g, t)
          const expandable = parts.length > 1
          return (
            <div key={g}>
              <button class="row" style="width:100%;padding:8px 0;text-align:left" onClick={() => expandable && setOpen(open === g ? null : g)}>
                <span style="width:96px;flex:none">{g}</span>
                <div class="progress grow" style="margin:0"><div style={`width:${Math.min(100, v / (tg.max * 1.25) * 100)}%;background:${volumeColor(v, t, g)}`} /></div>
                <b style="width:36px;text-align:right;flex:none">{fmt(v)}</b>
                <span style={`width:18px;flex:none;color:var(--sub);visibility:${expandable ? 'visible' : 'hidden'}`}><Icon name={open === g ? 'up' : 'down'} size={16} /></span>
              </button>
              {open === g && parts.map(p => {
                const pv = vol.parts[p] || 0, pt = targetFor(p, t)
                return (
                  <div class="row" style="padding:5px 0 5px 14px;font-size:14px">
                    <span class="muted" style="width:82px;flex:none">{SHORT[p] || p}</span>
                    <div class="progress grow" style="margin:0;height:5px"><div style={`width:${Math.min(100, pv / (pt.max * 1.25) * 100)}%;background:${volumeColor(pv, t, p)}`} /></div>
                    <span style="width:36px;text-align:right;flex:none">{fmt(pv)}</span>
                    <span class="sub" style="width:18px;flex:none" />
                  </div>
                )
              })}
            </div>
          )
        })}
        <div class="sub" style="margin-top:8px">Serie allenanti: esercizio principale 1, muscoli secondari 0,5.</div>
      </div>

      <GroupTrend done={done} custom={s.custom} t={t} />
      <Calendar done={done} />
      <MonthReport done={done} />

      {targets && (
        <Sheet onClose={() => setTargets(false)} title="Obiettivo di volume">
          <p class="sub" style="margin-top:0">Serie a settimana per un muscolo intero. Per i distretti l'obiettivo viene diviso in automatico.</p>
          <div class="row" style="justify-content:space-between;margin-top:8px"><span>Minimo</span><Stepper value={t.min} min={2} max={t.max - 1} onChange={v => update(st => { st.settings.targets = { ...t, min: v } })} /></div>
          <div class="row" style="justify-content:space-between;margin-top:8px"><span>Massimo</span><Stepper value={t.max} min={t.min + 1} max={40} onChange={v => update(st => { st.settings.targets = { ...t, max: v } })} /></div>
          <button class="btn block" style="margin-top:16px" onClick={() => setTargets(false)}>Fatto</button>
        </Sheet>
      )}
    </div>
  )
}

const Dot = ({ c }) => <span style={`display:inline-block;width:8px;height:8px;border-radius:4px;background:${c};margin-right:3px`} />

function diff(a, b, kg) {
  if (!b) return ''
  const d = a - b
  if (Math.abs(d) < (kg ? 1 : 0.5)) return '· ='
  return <span style={`color:${d > 0 ? 'var(--green)' : 'var(--red)'}`}>{d > 0 ? '↑' : '↓'}{kg ? fmtInt(Math.abs(d)) : Math.abs(d)}</span>
}

function GroupTrend({ done, custom, t }) {
  const [g, setG] = useState('Petto')
  const [part, setPart] = useState(null)
  const m = mondayKey()
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(m, -7 * (7 - i)))
  const muscle = part || g
  const values = weeks.map(w => { const v = setsPerMuscle(done, custom, weekStartMs(w), weekStartMs(w) + 7 * DAY); return part ? v.parts[part] || 0 : v.groups[g] || 0 })
  const parts = GROUPS.find(x => x[0] === g)?.[1] || []
  return (
    <div class="card">
      <h2>Andamento del volume</h2>
      <div class="chips" style="margin:10px 0 6px">
        {GROUPS.filter(x => x[0] !== 'Cardio').map(([x]) => <button class={'chip' + (g === x ? ' on' : '')} style="height:30px;font-size:13px" onClick={() => { setG(x); setPart(null) }}>{x}</button>)}
      </div>
      {parts.length > 1 && <div class="chips" style="margin-bottom:6px">
        {parts.map(p => <button class={'chip' + (part === p ? ' on' : '')} style="height:28px;font-size:12px" onClick={() => setPart(part === p ? null : p)}>{SHORT[p] || p}</button>)}
      </div>}
      <BarChart values={values} labels={weeks.map((w, i) => i % 2 === 1 || i === 7 ? keyLabel(w, { day: 'numeric', month: 'numeric' }) : '')}
        goal={targetFor(muscle, t).min} colorFor={v => volumeColor(v, t, muscle)} />
      <div class="sub">Serie a settimana, ultime 8 settimane · linea = minimo consigliato</div>
    </div>
  )
}

function Calendar({ done }) {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const days = new Set(done.map(w => dayKey(w.start)))
  const first = (month.getDay() + 6) % 7
  const n = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const today = dayKey()
  // Serie di settimane consecutive con almeno un allenamento
  let streak = 0, wk = mondayKey()
  const weeksWith = new Set(done.map(w => mondayKey(dayKey(w.start))))
  if (!weeksWith.has(wk)) wk = addDays(wk, -7)
  while (weeksWith.has(wk)) { streak++; wk = addDays(wk, -7) }
  const isCurMonth = month.getMonth() === new Date().getMonth() && month.getFullYear() === new Date().getFullYear()
  return (
    <div class="card">
      <div class="row">
        <h2 class="grow" style="text-transform:capitalize">{month.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}</h2>
        <button class="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Mese precedente"><Icon name="back" size={18} /></button>
        <button class="icon-btn" disabled={isCurMonth} style={isCurMonth ? 'opacity:.3' : ''} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Mese successivo"><Icon name="chevron" size={18} /></button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:8px;text-align:center">
        {WEEKDAYS.map(d => <div class="sub small">{d[0]}</div>)}
        {Array.from({ length: first }, () => <div />)}
        {Array.from({ length: n }, (_, i) => {
          const k = dayKey(new Date(month.getFullYear(), month.getMonth(), i + 1))
          const on = days.has(k)
          return <div style={`aspect-ratio:1;display:flex;align-items:center;justify-content:center;border-radius:50%;font-size:13px;
            ${on ? 'background:var(--accent);color:#fff;font-weight:600' : k === today ? 'border:1.5px solid var(--accent)' : ''}`}>{i + 1}</div>
        })}
      </div>
      <div class="row" style="margin-top:12px"><span style="font-size:20px">🔥</span><span><b>{streak}</b> {streak === 1 ? 'settimana' : 'settimane'} di fila con almeno un allenamento</span></div>
    </div>
  )
}

function MonthReport({ done }) {
  const now = new Date()
  const stats = (y, m) => {
    const ws = done.filter(w => { const d = new Date(w.start); return d.getFullYear() === y && d.getMonth() === m })
    return {
      workouts: ws.length,
      sets: ws.reduce((x, w) => x + w.exercises.reduce((y2, e) => y2 + doneSets(e).length, 0), 0),
      tonnage: ws.reduce((x, w) => x + w.exercises.reduce((y2, e) => y2 + doneSets(e).reduce((z, st) => z + (st.kg || 0) * (st.reps || 0), 0), 0), 0),
      minutes: ws.reduce((x, w) => x + Math.round((w.end - w.start) / 60000), 0)
    }
  }
  const cur = stats(now.getFullYear(), now.getMonth())
  const pm = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const prev = stats(pm.getFullYear(), pm.getMonth())
  return (
    <div class="card">
      <h2>Report di {now.toLocaleDateString('it-IT', { month: 'long' })}</h2>
      <div class="stats" style="flex-wrap:wrap">
        <div class="stat"><b>{cur.workouts}</b><span>Allenamenti {diff(cur.workouts, prev.workouts)}</span></div>
        <div class="stat"><b>{cur.sets}</b><span>Serie {diff(cur.sets, prev.sets)}</span></div>
      </div>
      <div class="stats">
        <div class="stat"><b>{fmtInt(cur.tonnage)} kg</b><span>Volume {diff(cur.tonnage, prev.tonnage, true)}</span></div>
        <div class="stat"><b>{Math.floor(cur.minutes / 60)}h {cur.minutes % 60}m</b><span>Tempo</span></div>
      </div>
      <div class="sub" style="margin-top:8px">Frecce: confronto con {pm.toLocaleDateString('it-IT', { month: 'long' })}.</div>
    </div>
  )
}

/** Scarico consigliato (stessa logica dell'app Android) */
function computeDeload(done) {
  const thisMon = mondayKey()
  const weekOf = ms => mondayKey(dayKey(ms))
  const sets = []
  done.forEach(w => w.exercises.forEach(e => { if (e.type !== 'C') doneSets(e).forEach(st => sets.push({ ...st, name: e.name, week: weekOf(w.start) })) }))
  const counts = Array.from({ length: 8 }, (_, i) => sets.filter(x => x.week === addDays(thisMon, -7 * (i + 1))).length)
  if (counts.slice(0, 5).some(c => c === 0)) return null
  const nz = counts.filter(c => c > 0), avg = nz.reduce((a, b) => a + b, 0) / nz.length
  if (counts.slice(0, 5).some(c => c < avg * 0.6)) return null
  const recent = [0, 1, 2, 3].map(i => addDays(thisMon, -7 * i))
  let considered = 0; const stalled = []
  const byName = {}
  sets.filter(x => x.kg > 0 && x.reps > 0).forEach(x => { (byName[x.name] = byName[x.name] || []).push(x) })
  Object.entries(byName).forEach(([name, list]) => {
    const best = {}
    list.forEach(x => { best[x.week] = Math.max(best[x.week] || 0, e1rm(x.kg, x.reps)) })
    const l2 = recent.slice(0, 2).map(w => best[w]).filter(Boolean), p2 = recent.slice(2).map(w => best[w]).filter(Boolean)
    if (!l2.length || !p2.length) return
    considered++
    if (Math.max(...l2) <= Math.max(...p2) * 1.005) stalled.push(name)
  })
  const twoAgo = addDays(thisMon, -7)
  const rpes = sets.filter(x => x.week >= twoAgo && x.rpe).map(x => x.rpe)
  const avgRpe = rpes.length >= 10 ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null
  const stall = considered >= 2 && stalled.length * 2 >= considered
  const hard = avgRpe != null && avgRpe >= 9
  if (!stall && !hard) return null
  let reason = ''
  if (stall) reason += `${stalled.length} esercizi su ${considered} sono fermi da 3 settimane`
  if (stall && hard) reason += ' e '
  if (hard) reason += `le serie sono molto pesanti (RPE medio ${fmt(avgRpe)})`
  return { reason, stalled: stalled.slice(0, 5) }
}

// ---------------------------------------------------------------------
// Esercizi: grafico del massimale stimato
// ---------------------------------------------------------------------

function ExerciseStats() {
  const s = useAppState()
  const [sel, setSel] = useState(null)
  const [q, setQ] = useState('')
  const list = useMemo(() => {
    const m = new Map()
    s.workouts.filter(w => w.end).forEach(w => w.exercises.forEach(e => {
      if (!doneSets(e).length) return
      const r = m.get(e.name) || { name: e.name, count: 0, last: 0, type: e.type }
      r.count++; r.last = Math.max(r.last, w.start); m.set(e.name, r)
    }))
    return [...m.values()].sort((a, b) => b.last - a.last)
  }, [s.workouts])
  if (!list.length) return <Empty icon="dumbbell" title="Nessun esercizio ancora" />
  const shown = list.filter(x => x.name.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <input class="field" placeholder="Cerca esercizio" value={q} onInput={e => setQ(e.target.value)} style="margin-bottom:10px" />
      <div class="card" style="padding:4px 14px">
        {shown.map(x => (
          <button class="list-item" style="width:100%;text-align:left" onClick={() => setSel(x.name)}>
            <div class="grow"><div class="ellipsis">{x.name}</div><div class="sub">{groupOf(findExercise(x.name, s.custom).p)} · {x.count} volt{x.count === 1 ? 'a' : 'e'}</div></div>
            <Icon name="chevron" size={18} style="color:var(--sub)" />
          </button>
        ))}
      </div>
      {sel && <ExerciseDetail name={sel} onClose={() => setSel(null)} />}
    </>
  )
}

function ExerciseDetail({ name, onClose }) {
  const s = useAppState()
  const [metric, setMetric] = useState('e1rm')
  const sessions = s.workouts.filter(w => w.end).sort((a, b) => a.start - b.start).map(w => {
    const sets = w.exercises.filter(e => e.name === name).flatMap(doneSets)
    if (!sets.length) return null
    return {
      start: w.start, sets,
      e1rm: Math.max(...sets.map(x => e1rm(x.kg, x.reps))),
      maxKg: Math.max(...sets.map(x => x.kg || 0)),
      volume: sets.reduce((t, x) => t + (x.kg || 0) * (x.reps || 0), 0),
      reps: Math.max(...sets.map(x => x.reps || 0))
    }
  }).filter(Boolean)
  const bodyweight = sessions.every(x => !x.maxKg)
  const m = bodyweight ? 'reps' : metric
  const pts = sessions.map(x => ({ x: x.start, y: x[m] }))
  const best = sessions.reduce((b, x) => x.e1rm > (b?.e1rm || 0) ? x : b, null)
  return (
    <Sheet full onClose={onClose} title={name}>
      <div style="overflow-y:auto;flex:1">
        {!bodyweight && <div class="seg">
          <button class={m === 'e1rm' ? 'on' : ''} onClick={() => setMetric('e1rm')}>1RM stimato</button>
          <button class={m === 'maxKg' ? 'on' : ''} onClick={() => setMetric('maxKg')}>Carico max</button>
          <button class={m === 'volume' ? 'on' : ''} onClick={() => setMetric('volume')}>Volume</button>
        </div>}
        <div class="card">
          {pts.length >= 2 ? <LineChart points={pts} labels={[keyLabel(dayKey(pts[0].x), { day: 'numeric', month: 'short' }), keyLabel(dayKey(pts.at(-1).x), { day: 'numeric', month: 'short' })]} />
            : <div class="sub center" style="padding:20px">Serve almeno un altro allenamento per il grafico.</div>}
        </div>
        {best && !bodyweight && <div class="stats">
          <div class="stat"><b>{fmt(best.e1rm, 0)} kg</b><span>1RM stimato</span></div>
          <div class="stat"><b>{fmt(Math.max(...sessions.map(x => x.maxKg)))} kg</b><span>Carico max</span></div>
          <div class="stat"><b>{sessions.length}</b><span>Sessioni</span></div>
        </div>}
        <div class="sub" style="margin:16px 4px 6px;font-weight:600">Storico</div>
        <div class="card" style="padding:4px 14px">
          {[...sessions].reverse().map(x => (
            <div class="list-item" style="align-items:flex-start">
              <div style="width:86px;flex:none" class="sub">{keyLabel(dayKey(x.start), { day: 'numeric', month: 'short', year: '2-digit' })}</div>
              <div class="grow small">{x.sets.map(st => st.kg ? `${fmt(st.kg)}×${st.reps}` : `${st.reps} rip`).join('  ·  ')}</div>
            </div>
          ))}
        </div>
      </div>
    </Sheet>
  )
}
