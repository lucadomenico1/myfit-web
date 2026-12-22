import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { Icon } from './icons.jsx'
import { Sheet, Confirm, Empty, Stepper, toast } from './ui.jsx'
import { useAppState, update, uid, e1rm, num, fmt, fmtInt, restText, dateLabel, doneSets, previousSets, getState, dayKey, addDays, mondayKey, weekday, WEEKDAYS, keyLabel } from './store.js'
import { GROUPS, groupOf, allExercises, findExercise } from './muscles.js'
import { publish, compressImage } from './social.js'
import { errorText } from './supabase.js'
import { scheduleRest, cancelRest } from './push.js'

const LOWER = ['Quadricipiti', 'Femorali', 'Glutei', 'Adduttori', 'Polpacci']
const REST_CHOICES = [30, 45, 60, 75, 90, 120, 150, 180, 240, 300]

// =====================================================================
// Tab Allenamento: schede, avvio, storico
// =====================================================================

export function WorkoutTab({ me }) {
  const s = useAppState()
  const [editing, setEditing] = useState(null) // template o {} per nuova
  const [detail, setDetail] = useState(null)
  const [del, setDel] = useState(null)
  const [delTpl, setDelTpl] = useState(null)
  const [tab, setTab] = useState('schede')
  const history = useMemo(() => s.workouts.filter(w => w.end).sort((a, b) => b.start - a.start), [s.workouts])

  const weekCount = history.filter(w => w.start > Date.now() - 7 * 86400000).length
  const weekVolume = history.filter(w => w.start > Date.now() - 7 * 86400000).reduce((t, w) => t + volumeOf(w), 0)

  const [planEdit, setPlanEdit] = useState(false)
  const [calc, setCalc] = useState(null)
  return (
    <div class="page">
      <div class="head">
        <h1>Allenamento</h1>
        <button class="icon-btn" onClick={() => setCalc('plates')} aria-label="Calcolatori"><CalcIcon /></button>
      </div>
      <PlanCard onEdit={() => setPlanEdit(true)} />

      <div class="card" style="margin-bottom:14px">
        <div class="row">
          <div class="grow">
            <div class="sub">Questa settimana</div>
            <div style="font-size:22px;font-weight:700;margin-top:2px">{weekCount} {weekCount === 1 ? 'allenamento' : 'allenamenti'}</div>
            <div class="sub">{fmtInt(weekVolume)} kg sollevati</div>
          </div>
          <Icon name="flame" size={34} stroke={1.6} style="color:var(--amber)" />
        </div>
        <button class="btn block" style="margin-top:14px" disabled={!!s.active} onClick={() => startWorkout(null)}>
          <Icon name="play" size={16} fill="currentColor" stroke={0} /> Allenamento libero
        </button>
      </div>

      <div class="seg">
        <button class={tab === 'schede' ? 'on' : ''} onClick={() => setTab('schede')}>Schede</button>
        <button class={tab === 'storico' ? 'on' : ''} onClick={() => setTab('storico')}>Storico</button>
        <button class={tab === 'record' ? 'on' : ''} onClick={() => setTab('record')}>Record</button>
      </div>

      {tab === 'schede' && <>
        {s.templates.length === 0 && <Empty icon="dumbbell" title="Nessuna scheda" text="Crea la tua prima scheda: esercizi, serie, range di ripetizioni e recupero." />}
        <div class="stack">
          {s.templates.map(t => (
            <div class="card" key={t.id}>
              <div class="row">
                <div class="grow">
                  <h2 class="ellipsis">{t.name}</h2>
                  <div class="sub ellipsis" style="margin-top:3px">{t.items.map(i => i.name).join(' · ') || 'Nessun esercizio'}</div>
                </div>
                <button class="icon-btn" onClick={() => setEditing(t)} aria-label="Modifica"><Icon name="edit" size={19} /></button>
                <button class="icon-btn" onClick={() => setDelTpl(t)} aria-label="Elimina"><Icon name="trash" size={19} /></button>
              </div>
              <button class="btn soft block sm" style="margin-top:12px" disabled={!!s.active || !t.items.length} onClick={() => startWorkout(t)}>Inizia</button>
            </div>
          ))}
        </div>
        <button class="btn ghost block" style="margin-top:14px" onClick={() => setEditing({})}><Icon name="plus" size={18} /> Nuova scheda</button>
      </>}

      {tab === 'storico' && <>
        {history.length === 0 && <Empty icon="history" title="Ancora nessun allenamento" text="Quando finisci un allenamento lo trovi qui." />}
        <div class="stack">
          {history.map(w => (
            <button class="card" style="text-align:left;width:100%" key={w.id} onClick={() => setDetail(w)}>
              <div class="row">
                <div class="grow">
                  <h2 class="ellipsis">{w.name}</h2>
                  <div class="sub">{dateLabel(w.start)} · {Math.round((w.end - w.start) / 60000)} min · {fmtInt(volumeOf(w))} kg</div>
                </div>
                <Icon name="chevron" size={18} style="color:var(--sub)" />
              </div>
            </button>
          ))}
        </div>
      </>}

      {tab === 'record' && <Records workouts={history} />}

      {editing && <TemplateEditor tpl={editing} onClose={() => setEditing(null)} />}
      {planEdit && <PlanEditor onClose={() => setPlanEdit(false)} />}
      {calc && <Calculators initial={calc} onClose={() => setCalc(null)} />}
      {detail && <WorkoutDetail w={detail} onClose={() => setDetail(null)} onDelete={() => { setDel(detail); setDetail(null) }} />}
      {del && <Confirm title="Eliminare l'allenamento?" text="Verranno cancellati anche le serie e i record collegati." ok="Elimina" danger
        onOk={() => update(st => { st.workouts = st.workouts.filter(x => x.id !== del.id) })} onClose={() => setDel(null)} />}
      {delTpl && <Confirm title={`Eliminare "${delTpl.name}"?`} text="Gli allenamenti già fatti restano nello storico." ok="Elimina" danger
        onOk={() => update(st => { st.templates = st.templates.filter(x => x.id !== delTpl.id); Object.keys(st.plan).forEach(k => { if (st.plan[k] === delTpl.id) delete st.plan[k] }) })} onClose={() => setDelTpl(null)} />}
    </div>
  )
}

export const volumeOf = w => w.exercises.reduce((t, e) => t + doneSets(e).reduce((a, x) => a + (x.kg || 0) * (x.reps || 0), 0), 0)

export function startWorkout(tpl) {
  const st = getState()
  const exRest = st.settings.exRest || {}
  update(s => {
    s.active = {
      id: uid(), name: tpl ? tpl.name : 'Allenamento libero', templateId: tpl?.id || null, start: Date.now(), end: null,
      exercises: (tpl?.items || []).map(i => newExercise(i.name, s, i))
    }
  })
  unlockAudio()
}

function newExercise(name, s, item) {
  const ex = findExercise(name, s.custom)
  const prev = previousSets(s.workouts, name)
  const n = item?.sets || Math.max(prev.length, 3)
  const rest = item?.rest || (s.settings.exRest || {})[name] || s.settings.rest || 90
  return {
    id: uid(), name, type: ex.t, rest, ss: false,
    target: item ? { reps: item.reps, repsMax: item.repsMax || null } : null,
    sets: Array.from({ length: n }, () => ({ kg: '', reps: '', done: false, type: 'N' }))
  }
}

// =====================================================================
// Editor scheda
// =====================================================================

function TemplateEditor({ tpl, onClose }) {
  const [name, setName] = useState(tpl.name || '')
  const [items, setItems] = useState(structuredClone(tpl.items || []))
  const [picking, setPicking] = useState(false)
  const s = getState()

  const set = (i, patch) => setItems(items.map((it, j) => j === i ? { ...it, ...patch } : it))
  const save = () => {
    if (!name.trim()) return toast('Dai un nome alla scheda')
    update(st => {
      const t = { id: tpl.id || uid(), name: name.trim(), items }
      const i = st.templates.findIndex(x => x.id === t.id)
      if (i >= 0) st.templates[i] = t; else st.templates.push(t)
      st.settings.exRest = st.settings.exRest || {}
      items.forEach(it => { st.settings.exRest[it.name] = it.rest })
    })
    onClose()
  }

  return (
    <Sheet full onClose={onClose} title={tpl.id ? 'Modifica scheda' : 'Nuova scheda'} right={<button class="btn sm" onClick={save}>Salva</button>}>
      <div style="overflow-y:auto;flex:1;margin:0 -2px;padding:0 2px">
        <input class="field" placeholder="Nome (es. Push, Gambe, Full body A)" value={name} onInput={e => setName(e.target.value)} />
        <div class="stack" style="margin-top:14px">
          {items.map((it, i) => (
            <div class="card" key={i} style="padding:14px">
              <div class="row">
                <div class="grow"><b class="ellipsis" style="display:block">{it.name}</b><span class="sub">{groupOf(findExercise(it.name, s.custom).p)}</span></div>
                {i > 0 && <button class="icon-btn" onClick={() => { const n = [...items];[n[i - 1], n[i]] = [n[i], n[i - 1]]; setItems(n) }} aria-label="Sposta su"><Icon name="up" size={18} /></button>}
                <button class="icon-btn" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label="Rimuovi"><Icon name="trash" size={18} /></button>
              </div>
              <div class="row" style="justify-content:space-between;margin-top:10px"><span class="sub">Serie</span><Stepper value={it.sets} min={1} max={10} onChange={v => set(i, { sets: v })} /></div>
              <div class="row" style="justify-content:space-between;margin-top:8px"><span class="sub">Ripetizioni da</span><Stepper value={it.reps} min={1} max={50} onChange={v => set(i, { reps: v, repsMax: it.repsMax && it.repsMax < v ? v : it.repsMax })} /></div>
              <div class="row" style="justify-content:space-between;margin-top:8px"><span class="sub">a (facoltativo)</span>
                <Stepper value={it.repsMax || it.reps} label={it.repsMax ? it.repsMax : '–'} min={it.reps} max={60}
                  onChange={v => set(i, { repsMax: v <= it.reps ? null : v })} /></div>
              <div class="sub" style="margin:10px 0 6px">Recupero</div>
              <div class="chips">{REST_CHOICES.map(r => <button class={'chip' + (it.rest === r ? ' on' : '')} onClick={() => set(i, { rest: r })}>{restText(r)}</button>)}</div>
            </div>
          ))}
        </div>
        <button class="btn soft block" style="margin-top:14px" onClick={() => setPicking(true)}><Icon name="plus" size={18} /> Aggiungi esercizio</button>
      </div>
      {picking && <ExercisePicker onClose={() => setPicking(false)} onPick={names => {
        setItems([...items, ...names.map(n => ({ name: n, sets: 3, reps: 8, repsMax: 12, rest: (s.settings.exRest || {})[n] || s.settings.rest || 90 }))])
        setPicking(false)
      }} />}
    </Sheet>
  )
}

// =====================================================================
// Scelta esercizi
// =====================================================================

export function ExercisePicker({ onClose, onPick }) {
  const s = useAppState()
  const [q, setQ] = useState('')
  const [group, setGroup] = useState(null)
  const [part, setPart] = useState(null)
  const [sel, setSel] = useState([])
  const [creating, setCreating] = useState(false)
  const all = useMemo(() => allExercises(s.custom), [s.custom])
  const list = all.filter(e => {
    if (q) return e.n.toLowerCase().includes(q.toLowerCase().trim())
    if (part) return e.p === part || e.s.includes(part)
    if (group) return groupOf(e.p) === group
    return true
  })
  const parts = group ? (GROUPS.find(g => g[0] === group)?.[1] || []) : []
  const toggle = n => setSel(sel.includes(n) ? sel.filter(x => x !== n) : [...sel, n])

  return (
    <Sheet full onClose={onClose} title="Esercizi" right={sel.length > 0 && <button class="btn sm" onClick={() => onPick(sel)}>Aggiungi {sel.length}</button>}>
      <div class="row" style="position:relative">
        <input class="field" placeholder="Cerca esercizio" value={q} onInput={e => setQ(e.target.value)} style="padding-left:40px" />
        <span style="position:absolute;left:12px;top:13px;color:var(--sub)"><Icon name="search" size={20} /></span>
      </div>
      <div class="chips" style="margin-top:10px">
        <button class={'chip' + (!group ? ' on' : '')} onClick={() => { setGroup(null); setPart(null) }}>Tutti</button>
        {GROUPS.map(([g]) => <button class={'chip' + (group === g ? ' on' : '')} onClick={() => { setGroup(g); setPart(null) }}>{g}</button>)}
      </div>
      {parts.length > 1 && <div class="chips" style="margin-top:8px">
        {parts.map(p => <button class={'chip' + (part === p ? ' on' : '')} style="height:30px;font-size:13px" onClick={() => setPart(part === p ? null : p)}>{p}</button>)}
      </div>}
      <div style="overflow-y:auto;flex:1;margin-top:8px">
        {list.map(e => (
          <button class="list-item" style="width:100%;text-align:left" onClick={() => toggle(e.n)}>
            <div class="grow"><div class="ellipsis">{e.n}</div><div class="sub">{e.p}{e.s.length ? ' · ' + e.s.join(', ') : ''}</div></div>
            <div class={'check' + (sel.includes(e.n) ? ' on' : '')} style="width:30px;height:30px;margin:0"><Icon name="check" size={16} /></div>
          </button>
        ))}
        {list.length === 0 && <Empty title="Nessun esercizio trovato" />}
        <button class="btn ghost block" style="margin:12px 0" onClick={() => setCreating(true)}><Icon name="plus" size={18} /> Crea esercizio</button>
      </div>
      {creating && <CreateExercise initial={q} onClose={() => setCreating(false)} onDone={n => { setCreating(false); setSel([...sel, n]) }} />}
    </Sheet>
  )
}

function CreateExercise({ initial, onClose, onDone }) {
  const [name, setName] = useState(initial || '')
  const [p, setP] = useState('Petto medio')
  const [t, setT] = useState('S')
  const parts = GROUPS.flatMap(g => g[1])
  const save = () => {
    if (!name.trim()) return
    update(s => { s.custom = [...(s.custom || []).filter(e => e.n !== name.trim()), { n: name.trim(), p, s: [], t }] })
    onDone(name.trim())
  }
  return (
    <Sheet onClose={onClose} title="Nuovo esercizio">
      <input class="field" placeholder="Nome" value={name} onInput={e => setName(e.target.value)} />
      <label class="lbl">Muscolo principale</label>
      <select class="field" value={p} onChange={e => setP(e.target.value)}>{parts.map(x => <option>{x}</option>)}</select>
      <label class="lbl">Tipo</label>
      <div class="seg">
        <button class={t === 'S' ? 'on' : ''} onClick={() => setT('S')}>Con carico</button>
        <button class={t === 'B' ? 'on' : ''} onClick={() => setT('B')}>Corpo libero</button>
        <button class={t === 'C' ? 'on' : ''} onClick={() => setT('C')}>Cardio</button>
      </div>
      <button class="btn block" onClick={save}>Crea</button>
    </Sheet>
  )
}

// =====================================================================
// Allenamento in corso
// =====================================================================

let audioCtx = null
export function unlockAudio() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)()
    if (audioCtx.state === 'suspended') audioCtx.resume()
    // Suono muto: su iPhone sblocca l'audio al primo tocco
    const o = audioCtx.createOscillator(), g = audioCtx.createGain()
    g.gain.value = 0; o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + 0.01)
  } catch {}
}
function beep() {
  try {
    if (!audioCtx) return
    if (audioCtx.state === 'suspended') audioCtx.resume()
    const t0 = audioCtx.currentTime
    for (let i = 0; i < 3; i++) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain()
      o.type = 'sine'; o.frequency.value = 880
      g.gain.setValueAtTime(0, t0 + i * 0.35)
      g.gain.linearRampToValueAtTime(0.5, t0 + i * 0.35 + 0.02)
      g.gain.linearRampToValueAtTime(0, t0 + i * 0.35 + 0.22)
      o.connect(g).connect(audioCtx.destination)
      o.start(t0 + i * 0.35); o.stop(t0 + i * 0.35 + 0.25)
    }
  } catch {}
  try { navigator.vibrate?.([300, 150, 300]) } catch {}
}

function useWakeLock(on) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock = null, dead = false
    const get = async () => { try { lock = await navigator.wakeLock.request('screen') } catch {} }
    const vis = () => { if (document.visibilityState === 'visible' && !dead) get() }
    get(); document.addEventListener('visibilitychange', vis)
    return () => { dead = true; document.removeEventListener('visibilitychange', vis); lock?.release?.() }
  }, [on])
}

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return now
}

export function ActiveWorkout({ me, profile, onMinimize }) {
  const s = useAppState()
  const w = s.active
  const [picking, setPicking] = useState(false)
  const [menu, setMenu] = useState(null) // indice esercizio
  const [setMenuAt, setSetMenuAt] = useState(null) // [esercizio, serie]
  const [noteFor, setNoteFor] = useState(null)
  const [calc, setCalc] = useState(null)
  const [restPick, setRestPick] = useState(null)
  const [finish, setFinish] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [summary, setSummary] = useState(null)
  const [rest, setRest] = useState(null) // { end, total }
  const now = useNow(rest ? 250 : 1000)
  const alerted = useRef(0)
  useWakeLock(!!w)

  // Notifica dal server (suona anche a schermo bloccato): una per ogni recupero, spostata se cambi il tempo
  const alarm = useRef(null)
  useEffect(() => {
    const prev = alarm.current
    alarm.current = null
    if (prev) prev.then(cancelRest)
    if (rest && rest.end - Date.now() > 4000) alarm.current = scheduleRest(rest.end, rest.next ? `Prossimo: ${rest.next}` : 'Tocca a te!')
  }, [rest?.end])

  // Fine recupero: suona una volta (se l'app era in background ci ha già pensato la notifica)
  useEffect(() => {
    if (rest && now >= rest.end && alerted.current !== rest.end) {
      alerted.current = rest.end
      if (s.settings.sound !== false && now - rest.end < 3000) beep()
      setTimeout(() => setRest(r => (r && r.end === rest.end ? null : r)), 1500)
    }
  }, [now, rest])

  if (!w && summary) return <Summary sum={summary} me={me} onClose={() => setSummary(null)} />
  if (!w) return null

  const upd = fn => update(st => { if (st.active) fn(st.active, st) })
  const elapsed = Math.floor((now - w.start) / 1000)
  const doneCount = w.exercises.reduce((t, e) => t + doneSets(e).length, 0)

  const toggleSet = (ei, si) => {
    unlockAudio()
    const ex = w.exercises[ei], set = ex.sets[si]
    const willDone = !set.done
    // Se vuoti, usa i valori suggeriti (segnaposto)
    const ph = placeholderFor(s, ex, si)
    const kg = set.kg === '' && ph.kg != null ? ph.kg : set.kg
    const reps = set.reps === '' && ph.reps != null ? ph.reps : set.reps
    if (willDone && (ex.type === 'C' ? kg === '' : reps === '' || reps == null)) {
      return toast(ex.type === 'C' ? 'Inserisci i minuti' : 'Inserisci le ripetizioni')
    }
    upd(a => {
      const x = a.exercises[ei].sets[si]
      if (willDone) { x.kg = kg; x.reps = reps }
      x.done = willDone
    })
    if (willDone && ex.type !== 'C' && !ex.ss) {
      const left = ex.sets.filter((x, j) => j !== si && !x.done).length
      const next = left ? `${ex.name}, serie ${ex.sets.length - left + 1}` : (w.exercises[ei + 1]?.name || '')
      setRest({ end: Date.now() + ex.rest * 1000, total: ex.rest, next })
    }
  }

  const doFinish = () => {
    const sum = buildSummary(w, s)
    update(st => {
      const a = st.active
      a.end = Date.now()
      // Tiene solo le serie completate
      a.exercises = a.exercises.map(e => ({ ...e, sets: e.sets.filter(x => x.done) })).filter(e => e.sets.length)
      if (a.exercises.length) st.workouts.push(a)
      st.active = null
    })
    setRest(null)
    setSummary(sum)
  }

  return (
    <div style="position:fixed;inset:0;background:var(--bg);z-index:40;overflow-y:auto">
      <div class="page" style={`padding-bottom:${rest ? 150 : 40}px`}>
        <div class="head">
          <button class="icon-btn" onClick={onMinimize} aria-label="Riduci"><Icon name="down" /></button>
          <div class="center grow">
            <div style="font-weight:600" class="ellipsis">{w.name}</div>
            <div class="sub" style="font-variant-numeric:tabular-nums">{clock(elapsed)} · {doneCount} serie</div>
          </div>
          <button class="btn green sm" onClick={() => setFinish(true)}>Fine</button>
        </div>

        {w.exercises.length === 0 && <Empty icon="dumbbell" title="Aggiungi il primo esercizio" />}

        <div class="stack">
          {w.exercises.map((ex, ei) => {
            const prev = previousSets(s.workouts, ex.name)
            const sug = suggestion(s, ex)
            const cardio = ex.type === 'C'
            return (
              <div class="card" key={ex.id} style={`padding:14px 12px;${ex.ss || w.exercises[ei - 1]?.ss ? 'border-left:4px solid #8B5CF6;' : ''}${w.exercises[ei - 1]?.ss ? 'margin-top:4px;' : ''}`}>
                {ex.ss && !w.exercises[ei - 1]?.ss && <div class="small" style="color:#8B5CF6;font-weight:600;margin-bottom:4px">SUPERSERIE · recupero dopo l'ultimo esercizio</div>}
                <div class="row">
                  <div class="grow">
                    <h2 style="color:var(--accent)" class="ellipsis">{ex.name}</h2>
                    {ex.target && <div class="target">Obiettivo: {ex.target.repsMax ? `${ex.target.reps}–${ex.target.repsMax}` : ex.target.reps} ripetizioni</div>}
                    {s.settings.exNotes?.[ex.name] && <div class="sub" style="margin-top:3px;white-space:pre-wrap">📝 {s.settings.exNotes[ex.name]}</div>}
                  </div>
                  <button class="icon-btn" onClick={() => setMenu(ei)} aria-label="Opzioni"><Icon name="more" /></button>
                </div>
                {!cardio && <button class="row sub" style="margin-top:6px;gap:5px" onClick={() => setRestPick(ei)}><Icon name="clock" size={15} /> Recupero {restText(ex.rest)}</button>}
                {sug && <div class="banner" style="margin:10px 0 0;padding:9px 12px;font-size:13px">{sug}</div>}
                <div class="set-head"><span>Serie</span><span>Prec.</span><span>{cardio ? 'Min' : 'Kg'}</span><span>{cardio ? 'Km' : 'Rip'}</span><span /></div>
                {ex.sets.map((st, si) => {
                  const p = prev[si]
                  const ph = placeholderFor(s, ex, si)
                  return (
                    <div class={'set-row' + (st.done ? ' done' : '')} key={si}>
                      <button class="set-num" onClick={() => setSetMenuAt([ei, si])} style={`color:${SET_TYPES[st.type]?.color || 'var(--sub)'}`}>
                        {st.type && st.type !== 'N' ? SET_TYPES[st.type].short : ex.sets.slice(0, si + 1).filter(x => x.type !== 'W').length}
                        {st.rpe ? <div style="font-size:9px;line-height:1;color:var(--sub)">@{fmt(st.rpe)}</div> : null}</button>
                      <div class="set-prev">{p ? (cardio ? `${fmt(p.kg)}′` : p.kg ? `${fmt(p.kg)}×${p.reps}` : `${p.reps} rip`) : '–'}</div>
                      <input class="set-input" inputMode="decimal" value={st.kg} placeholder={ph.kg != null ? fmt(ph.kg) : (cardio ? 'min' : ex.type === 'B' ? '+kg' : 'kg')}
                        onInput={e => upd(a => { a.exercises[ei].sets[si].kg = num(e.target.value) ?? '' })} />
                      <input class="set-input" inputMode={cardio ? 'decimal' : 'numeric'} value={st.reps}
                        placeholder={ph.reps != null ? String(ph.reps) : ex.target ? (ex.target.repsMax ? `${ex.target.reps}-${ex.target.repsMax}` : String(ex.target.reps)) : (cardio ? 'km' : 'rip')}
                        onInput={e => upd(a => { a.exercises[ei].sets[si].reps = cardio ? (num(e.target.value) ?? '') : (parseInt(e.target.value) || '') })} />
                      <button class={'check' + (st.done ? ' on' : '')} onClick={() => toggleSet(ei, si)} aria-label="Serie fatta"><Icon name="check" size={18} stroke={2.6} /></button>
                    </div>
                  )
                })}
                <div class="row" style="margin-top:8px">
                  <button class="btn ghost sm grow" onClick={() => upd(a => {
                    const l = a.exercises[ei].sets.at(-1)
                    a.exercises[ei].sets.push({ kg: l?.kg ?? '', reps: l?.reps ?? '', done: false, type: 'N' })
                  })}><Icon name="plus" size={16} /> Serie</button>
                  {ex.sets.length > 1 && <button class="btn ghost sm" onClick={() => upd(a => { a.exercises[ei].sets.pop() })}>– Serie</button>}
                </div>
              </div>
            )
          })}
        </div>

        <button class="btn soft block" style="margin-top:14px" onClick={() => setPicking(true)}><Icon name="plus" size={18} /> Aggiungi esercizio</button>
        <button class="btn danger block" style="margin-top:6px" onClick={() => setDiscard(true)}>Annulla allenamento</button>
      </div>

      {rest && <RestBar rest={rest} now={now} sound={s.settings.sound !== false}
        onAdd={d => setRest(r => ({ ...r, end: Math.max(Date.now() + 1000, r.end + d * 1000), total: Math.max(5, r.total + d) }))}
        onSkip={() => setRest(null)} onSound={() => update(st => { st.settings.sound = st.settings.sound === false })} />}

      {picking && <ExercisePicker onClose={() => setPicking(false)} onPick={names => {
        upd((a, st) => { names.forEach(n => a.exercises.push(newExercise(n, st))) }); setPicking(false)
      }} />}

      {menu != null && w.exercises[menu] && (
        <Sheet onClose={() => setMenu(null)} title={w.exercises[menu].name}>
          {menu > 0 && <button class="list-item" style="width:100%" onClick={() => { upd(a => { const e = a.exercises;[e[menu - 1], e[menu]] = [e[menu], e[menu - 1]] }); setMenu(null) }}><Icon name="up" size={20} /> Sposta su</button>}
          {menu < w.exercises.length - 1 && <button class="list-item" style="width:100%" onClick={() => { upd(a => { const e = a.exercises;[e[menu + 1], e[menu]] = [e[menu], e[menu + 1]] }); setMenu(null) }}><Icon name="down" size={20} /> Sposta giù</button>}
          {w.exercises[menu].type !== 'C' && <button class="list-item" style="width:100%" onClick={() => { setRestPick(menu); setMenu(null) }}><Icon name="clock" size={20} /> Tempo di recupero</button>}
          <button class="list-item" style="width:100%" onClick={() => { setNoteFor(w.exercises[menu].name); setMenu(null) }}><Icon name="edit" size={20} /> Nota sull'esercizio</button>
          {menu < w.exercises.length - 1 && <button class="list-item" style="width:100%" onClick={() => { upd(a => { a.exercises[menu].ss = !a.exercises[menu].ss }); setMenu(null) }}>
            <Icon name="users" size={20} /> {w.exercises[menu].ss ? 'Togli superserie' : 'Superserie con il successivo'}</button>}
          {w.exercises[menu].type !== 'C' && <button class="list-item" style="width:100%" onClick={() => { setCalc('plates'); setMenu(null) }}><CalcIcon /> Calcolatore dischi e massimale</button>}
          <button class="list-item" style="width:100%;color:var(--red)" onClick={() => { upd(a => { a.exercises.splice(menu, 1) }); setMenu(null) }}><Icon name="trash" size={20} /> Rimuovi esercizio</button>
        </Sheet>
      )}

      {restPick != null && w.exercises[restPick] && (
        <Sheet onClose={() => setRestPick(null)} title="Recupero">
          <p class="sub" style="margin-top:0">Viene ricordato per {w.exercises[restPick].name} anche nelle prossime volte e nelle schede.</p>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">
            {REST_CHOICES.map(r => <button class={'chip' + (w.exercises[restPick].rest === r ? ' on' : '')} onClick={() => {
              const name = w.exercises[restPick].name
              update(st => {
                st.active.exercises[restPick].rest = r
                st.settings.exRest = { ...(st.settings.exRest || {}), [name]: r }
                st.templates.forEach(t => t.items.forEach(i => { if (i.name === name) i.rest = r }))
              })
              setRestPick(null)
            }}>{restText(r)}</button>)}
          </div>
        </Sheet>
      )}

      {setMenuAt && w.exercises[setMenuAt[0]]?.sets[setMenuAt[1]] && (() => {
        const [ei, si] = setMenuAt, st = w.exercises[ei].sets[si]
        return (
          <Sheet onClose={() => setSetMenuAt(null)} title={`Serie ${si + 1} · ${w.exercises[ei].name}`}>
            <div class="sub" style="margin-bottom:6px">Tipo di serie</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              {Object.entries(SET_TYPES).map(([k, t]) => <button class={'chip' + ((st.type || 'N') === k ? ' on' : '')} onClick={() => upd(a => { a.exercises[ei].sets[si].type = k })}>{t.label}</button>)}
            </div>
            <div class="sub" style="margin:14px 0 6px">RPE (quanto era dura: 10 = non ne avevo più)</div>
            <div class="chips">
              <button class={'chip' + (!st.rpe ? ' on' : '')} onClick={() => upd(a => { a.exercises[ei].sets[si].rpe = null })}>–</button>
              {[6, 7, 7.5, 8, 8.5, 9, 9.5, 10].map(r => <button class={'chip' + (st.rpe === r ? ' on' : '')} onClick={() => upd(a => { a.exercises[ei].sets[si].rpe = r })}>{fmt(r)}</button>)}
            </div>
            <button class="btn danger block" style="margin-top:14px" disabled={w.exercises[ei].sets.length <= 1} onClick={() => { upd(a => { a.exercises[ei].sets.splice(si, 1) }); setSetMenuAt(null) }}>Elimina serie</button>
          </Sheet>
        )
      })()}
      {noteFor && <NoteSheet name={noteFor} onClose={() => setNoteFor(null)} />}
      {calc && <Calculators initial={calc} onClose={() => setCalc(null)} />}

      {finish && <Confirm title="Finire l'allenamento?" text={doneCount ? 'Le serie non spuntate non vengono salvate.' : 'Non hai spuntato nessuna serie: l\'allenamento non verrà salvato.'}
        ok="Fine" onOk={doFinish} onClose={() => setFinish(false)} />}
      {discard && <Confirm title="Annullare l'allenamento?" text="Tutto quello che hai inserito verrà perso." ok="Annulla allenamento" danger
        onOk={() => { update(st => { st.active = null }); setRest(null) }} onClose={() => setDiscard(false)} />}
    </div>
  )
}

function RestBar({ rest, now, onAdd, onSkip, sound, onSound }) {
  const left = Math.max(0, Math.ceil((rest.end - now) / 1000))
  const pct = Math.min(100, (1 - (rest.end - now) / (rest.total * 1000)) * 100)
  return (
    <div class="restbar">
      <div class="row">
        <div class="grow">
          <div class="sub">{left === 0 ? 'Recupero finito!' : 'Recupero'}</div>
          <div class="time" style={left === 0 ? 'color:var(--green)' : ''}>{clock(left)}</div>
        </div>
        <button class="icon-btn" onClick={onSound} aria-label="Suono">{sound ? <Icon name="volume" size={20} /> : <Icon name="mute" size={20} />}</button>
        <button class="btn ghost sm" onClick={() => onAdd(-15)}>−15</button>
        <button class="btn ghost sm" onClick={() => onAdd(15)}>+15</button>
        <button class="btn sm" onClick={onSkip}>Salta</button>
      </div>
      <div class="progress"><div style={`width:${pct}%`} /></div>
    </div>
  )
}

const clock = sec => {
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s2 = sec % 60
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s2).padStart(2, '0')
}

/** Valori suggeriti per una serie: dalla volta precedente, dentro il range della scheda */
function placeholderFor(s, ex, si) {
  const prev = previousSets(s.workouts, ex.name)
  const p = prev[si] || prev.at(-1)
  const lastDone = ex.sets.slice(0, si).filter(x => x.done).at(-1)
  if (lastDone) return { kg: lastDone.kg === '' ? null : lastDone.kg, reps: lastDone.reps === '' ? null : lastDone.reps }
  if (!p) return { kg: null, reps: ex.target ? ex.target.reps : null }
  let reps = p.reps
  if (ex.target) reps = Math.max(ex.target.reps, Math.min(ex.target.repsMax || ex.target.reps, reps || ex.target.reps))
  return { kg: p.kg || null, reps }
}

/** Consiglio di sovraccarico progressivo (stessa logica dell'app Android) */
function suggestion(s, ex) {
  if (ex.type === 'C') return null
  const last = previousSets(s.workouts, ex.name)
  if (!last.length) return null
  const target = ex.target?.repsMax || ex.target?.reps || 12
  const minReps = Math.min(...last.map(x => x.reps || 0))
  const top = Math.max(...last.map(x => x.kg || 0))
  const step = LOWER.includes(groupOf(findExercise(ex.name, s.custom).p)) ? 5 : 2.5
  if (ex.type === 'B' && top <= 0) return 'Prova una ripetizione in più'
  if (minReps >= target) return `Hai chiuso tutte le serie a ${target}+ rip: prova ${fmt(top + step)} kg`
  return null
}

function buildSummary(w, s) {
  const exercises = [], prs = []
  let sets = 0, volume = 0
  w.exercises.forEach(ex => {
    const list = doneSets(ex)
    if (!list.length) return
    sets += list.length
    if (ex.type === 'C') {
      const min = list.reduce((t, x) => t + (x.kg || 0), 0), km = list.reduce((t, x) => t + (x.reps || 0), 0)
      exercises.push({ name: ex.name, best: `${fmt(min)} min · ${fmt(km, 2)} km` })
      return
    }
    volume += list.reduce((t, x) => t + (x.kg || 0) * (x.reps || 0), 0)
    const top = list.reduce((b, x) => e1rm(x.kg, x.reps) > e1rm(b.kg, b.reps) ? x : b, list[0])
    exercises.push({ name: ex.name, best: top.kg ? `${fmt(top.kg)} kg × ${top.reps}` : `${top.reps} rip` })
    const hist = s.workouts.filter(o => o.end && o.start < w.start).flatMap(o => o.exercises.filter(e => e.name === ex.name).flatMap(doneSets))
    if (hist.length && top.kg) {
      const pW = Math.max(...hist.map(x => x.kg || 0)), pE = Math.max(...hist.map(x => e1rm(x.kg, x.reps)))
      const mW = Math.max(...list.map(x => x.kg || 0)), mE = Math.max(...list.map(x => e1rm(x.kg, x.reps)))
      if (mW > pW) prs.push(`${ex.name}: Carico massimo ${fmt(mW)} kg`)
      else if (mE > pE + 0.01) prs.push(`${ex.name}: 1RM stimato ${fmt(mE)} kg`)
    }
  })
  return { name: w.name, durationMin: Math.round((Date.now() - w.start) / 60000), sets, volume, exercises, prs }
}

// =====================================================================
// Riepilogo e condivisione
// =====================================================================

function Summary({ sum, me, onClose }) {
  const [sharing, setSharing] = useState(false)
  if (!sum.sets) {
    return <Sheet onClose={onClose}><Empty icon="info" title="Allenamento non salvato" text="Non c'erano serie completate." /><button class="btn block" onClick={onClose}>Ok</button></Sheet>
  }
  return (
    <Sheet onClose={onClose}>
      <div class="center" style="margin-bottom:12px">
        <div style="font-size:40px">💪</div>
        <h1 style="font-size:24px">Ottimo lavoro!</h1>
        <div class="sub">{sum.name}</div>
      </div>
      <div class="stats">
        <div class="stat"><b>{sum.durationMin} min</b><span>Durata</span></div>
        <div class="stat"><b>{fmtInt(sum.volume)} kg</b><span>Volume</span></div>
        <div class="stat"><b>{sum.sets}</b><span>Serie</span></div>
      </div>
      {sum.prs.length > 0 && <div style="margin-top:6px">{sum.prs.map(p => <span class="pr">🏆 {p}</span>)}</div>}
      <div class="card" style="margin-top:12px;padding:12px 14px">
        {sum.exercises.map(e => <div class="ex-line"><span class="ellipsis">{e.name}</span><b style="flex:none">{e.best}</b></div>)}
      </div>
      <div class="row" style="margin-top:14px">
        <button class="btn ghost grow" onClick={onClose}>Chiudi</button>
        <button class="btn grow" onClick={() => setSharing(true)}><Icon name="share" size={18} /> Condividi</button>
      </div>
      {sharing && <ShareSheet sum={sum} me={me} onClose={() => setSharing(false)} onDone={() => { setSharing(false); onClose(); toast('Pubblicato nel feed') }} />}
    </Sheet>
  )
}

function ShareSheet({ sum, me, onClose, onDone }) {
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const go = async () => {
    setBusy(true); setErr(null)
    try {
      const data = { duration_min: sum.durationMin, volume: sum.volume, sets: sum.sets, exercises: sum.exercises, prs: sum.prs }
      await publish(me, { kind: 'workout', title: sum.name, body: note.trim(), data, photo: photo ? await compressImage(photo) : null })
      onDone()
    } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }
  return (
    <Sheet onClose={onClose} title="Condividi con gli amici">
      <textarea class="field" placeholder="Com'è andata? (facoltativo)" value={note} onInput={e => setNote(e.target.value)} />
      {preview && <img src={preview} class="post-photo" />}
      <label class="btn ghost block" style="margin-top:10px">
        <Icon name="camera" size={18} /> {photo ? 'Cambia foto' : 'Aggiungi foto'}
        <input type="file" accept="image/*" style="display:none" onChange={e => { const f = e.target.files?.[0]; if (f) { setPhoto(f); setPreview(URL.createObjectURL(f)) } }} />
      </label>
      {err && <div class="error">{err}</div>}
      <button class="btn block" style="margin-top:12px" disabled={busy} onClick={go}>{busy ? 'Pubblicazione…' : 'Pubblica'}</button>
    </Sheet>
  )
}

// =====================================================================
// Dettaglio e record
// =====================================================================

function WorkoutDetail({ w, onClose, onDelete }) {
  return (
    <Sheet onClose={onClose} title={w.name} right={<button class="icon-btn" onClick={onDelete} aria-label="Elimina" style="color:var(--red)"><Icon name="trash" size={19} /></button>}>
      <div class="sub">{dateLabel(w.start)} · {new Date(w.start).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</div>
      <div class="stats">
        <div class="stat"><b>{Math.round((w.end - w.start) / 60000)} min</b><span>Durata</span></div>
        <div class="stat"><b>{fmtInt(volumeOf(w))} kg</b><span>Volume</span></div>
        <div class="stat"><b>{w.exercises.reduce((t, e) => t + doneSets(e).length, 0)}</b><span>Serie</span></div>
      </div>
      <div class="stack" style="margin-top:12px">
        {w.exercises.map(e => (
          <div class="card" style="padding:12px 14px">
            <b>{e.name}</b>
            {e.sets.map((x, i) => <div class="ex-line sub"><span>{x.type === 'W' ? 'Riscaldamento' : `Serie ${i + 1}`}</span>
              <span>{e.type === 'C' ? `${fmt(x.kg)} min · ${fmt(x.reps, 2)} km` : x.kg ? `${fmt(x.kg)} kg × ${x.reps}` : `${x.reps} rip`}</span></div>)}
          </div>
        ))}
      </div>
    </Sheet>
  )
}

function Records({ workouts }) {
  const recs = useMemo(() => {
    const m = new Map()
    workouts.forEach(w => w.exercises.forEach(e => {
      if (e.type === 'C') return
      doneSets(e).forEach(x => {
        if (!x.kg) return
        const r = m.get(e.name) || { name: e.name, kg: 0, e1: 0, reps: 0, date: 0 }
        if (x.kg > r.kg) { r.kg = x.kg; r.reps = x.reps; r.date = w.start }
        r.e1 = Math.max(r.e1, e1rm(x.kg, x.reps))
        m.set(e.name, r)
      })
    }))
    return [...m.values()].sort((a, b) => b.date - a.date)
  }, [workouts])
  if (!recs.length) return <Empty icon="trophy" title="Nessun record ancora" text="I tuoi carichi migliori appariranno qui." />
  return (
    <div class="card" style="padding:4px 14px">
      {recs.map(r => (
        <div class="list-item">
          <div class="grow"><div class="ellipsis" style="font-weight:500">{r.name}</div><div class="sub">{dateLabel(r.date)}</div></div>
          <div style="text-align:right"><b>{fmt(r.kg)} kg × {r.reps}</b><div class="sub">1RM ~{fmt(r.e1, 0)} kg</div></div>
        </div>
      ))}
    </div>
  )
}

// =====================================================================
// Tipi di serie, note, programma settimanale, calcolatori
// =====================================================================

export const SET_TYPES = {
  N: { label: 'Normale', short: '', color: 'var(--sub)' },
  W: { label: 'Riscaldamento', short: 'R', color: 'var(--amber)' },
  D: { label: 'Drop set', short: 'D', color: '#8B5CF6' },
  F: { label: 'A cedimento', short: 'C', color: 'var(--red)' }
}

const CalcIcon = () => <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="2" width="16" height="20" rx="2" /><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h4" /></svg>

function NoteSheet({ name, onClose }) {
  const s = getState()
  const [v, setV] = useState(s.settings.exNotes?.[name] || '')
  return (
    <Sheet onClose={onClose} title={name}>
      <p class="sub" style="margin-top:0">La nota resta salvata e la rivedi ogni volta che fai questo esercizio.</p>
      <textarea class="field" value={v} onInput={e => setV(e.target.value)} placeholder="Es. sedile al 4, presa larga…" />
      <button class="btn block" style="margin-top:12px" onClick={() => { update(st => { st.settings.exNotes = { ...(st.settings.exNotes || {}) }; if (v.trim()) st.settings.exNotes[name] = v.trim(); else delete st.settings.exNotes[name] }); onClose() }}>Salva</button>
    </Sheet>
  )
}

function PlanCard({ onEdit }) {
  const s = useAppState()
  const today = dayKey()
  const plan = s.plan || {}
  if (!Object.keys(plan).length) {
    return s.templates.length ? (
      <button class="card row" style="width:100%;text-align:left;margin-bottom:14px" onClick={onEdit}>
        <Icon name="history" size={22} style="color:var(--accent)" />
        <div class="grow"><b>Programma settimanale</b><div class="sub">Assegna le schede ai giorni della settimana</div></div>
        <Icon name="chevron" size={18} style="color:var(--sub)" />
      </button>
    ) : null
  }
  const tpl = id => s.templates.find(t => t.id === id)
  const doneDays = new Set(s.workouts.filter(w => w.end).map(w => dayKey(w.start)))
  const todayTpl = tpl(plan[weekday(today)])
  const mon = mondayKey()
  // Giorno programmato di questa settimana, già passato, senza allenamento
  let missed = null
  for (let k = mon; k < today; k = addDays(k, 1)) {
    const t = tpl(plan[weekday(k)])
    if (t && !doneDays.has(k)) missed = { day: k, t }
  }
  const doneToday = doneDays.has(today)
  return (
    <div class="card" style="margin-bottom:14px">
      <div class="row">
        <div class="grow"><div class="sub">Programma · oggi</div>
          <h2 style="margin-top:2px">{todayTpl ? todayTpl.name : 'Riposo'}{doneToday && todayTpl ? ' ✓' : ''}</h2></div>
        <button class="icon-btn" onClick={onEdit} aria-label="Modifica programma"><Icon name="edit" size={19} /></button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:10px">
        {WEEKDAYS.map((d, i) => {
          const k = addDays(mon, i), t = tpl(plan[i + 1])
          const st = doneDays.has(k) ? 'done' : t ? (k < today ? 'missed' : 'plan') : 'rest'
          const bg = { done: 'var(--green)', missed: 'color-mix(in srgb,var(--red) 18%,transparent)', plan: 'var(--accent-soft)', rest: 'var(--soft)' }[st]
          const fg = { done: '#fff', missed: 'var(--red)', plan: 'var(--accent)', rest: 'var(--sub)' }[st]
          return <div style={`text-align:center;border-radius:10px;padding:6px 0;background:${bg};color:${fg};${k === today ? 'outline:2px solid var(--accent);outline-offset:1px;' : ''}`}>
            <div class="small" style="font-weight:600">{d}</div><div style="font-size:10px" class="ellipsis">{t ? t.name.slice(0, 6) : '–'}</div></div>
        })}
      </div>
      {todayTpl && !doneToday && <button class="btn block" style="margin-top:12px" disabled={!!s.active} onClick={() => startWorkout(todayTpl)}><Icon name="play" size={16} fill="currentColor" stroke={0} /> Inizia {todayTpl.name}</button>}
      {missed && !todayTpl && !doneToday && <div class="banner" style="margin:12px 0 0">
        Hai saltato <b>{missed.t.name}</b> di {keyLabel(missed.day, { weekday: 'long' })}.
        <button class="btn sm" style="margin-top:8px;width:100%" disabled={!!s.active} onClick={() => startWorkout(missed.t)}>Recuperalo oggi</button></div>}
    </div>
  )
}

function PlanEditor({ onClose }) {
  const s = useAppState()
  const [plan, setPlan] = useState({ ...(s.plan || {}) })
  const full = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica']
  return (
    <Sheet onClose={onClose} title="Programma settimanale" right={<button class="btn sm" onClick={() => { update(st => { st.plan = plan }); onClose() }}>Salva</button>}>
      {!s.templates.length && <div class="banner">Prima crea almeno una scheda.</div>}
      {full.map((d, i) => (
        <div class="list-item">
          <span style="width:92px;flex:none">{d}</span>
          <select class="field grow" style="height:40px" value={plan[i + 1] || ''} onChange={e => { const p = { ...plan }; if (e.target.value) p[i + 1] = e.target.value; else delete p[i + 1]; setPlan(p) }}>
            <option value="">Riposo</option>
            {s.templates.map(t => <option value={t.id}>{t.name}</option>)}
          </select>
        </div>
      ))}
    </Sheet>
  )
}

function Calculators({ initial, onClose }) {
  const [tab, setTab] = useState(initial)
  return (
    <Sheet onClose={onClose} title="Calcolatori">
      <div class="seg"><button class={tab === 'plates' ? 'on' : ''} onClick={() => setTab('plates')}>Dischi</button><button class={tab === 'rm' ? 'on' : ''} onClick={() => setTab('rm')}>Massimale</button></div>
      {tab === 'plates' ? <PlateCalc /> : <OneRmCalc />}
    </Sheet>
  )
}

const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25]
const PLATE_COLORS = { 25: '#E5484D', 20: '#2563EB', 15: '#F59E0B', 10: '#16A34A', 5: '#F4F4F6', 2.5: '#111114', 1.25: '#9CA3AF' }
function PlateCalc() {
  const [target, setTarget] = useState('100')
  const [bar, setBar] = useState(20)
  const t = num(target) || 0
  let side = Math.max(0, (t - bar) / 2)
  const out = []
  PLATES.forEach(p => { while (side >= p - 1e-9) { out.push(p); side -= p } })
  const real = bar + out.reduce((a, b) => a + b, 0) * 2
  return (
    <>
      <label class="lbl" style="margin-top:0">Peso totale (kg)</label>
      <input class="field" inputMode="decimal" value={target} onInput={e => setTarget(e.target.value)} style="font-size:20px;font-weight:600;text-align:center" />
      <div class="sub" style="margin:12px 0 6px">Bilanciere</div>
      <div class="chips">{[20, 15, 10, 0].map(b => <button class={'chip' + (bar === b ? ' on' : '')} onClick={() => setBar(b)}>{b ? `${b} kg` : 'Nessuno'}</button>)}</div>
      <div class="card" style="margin-top:14px;padding:18px 10px">
        <div style="display:flex;align-items:center;justify-content:center;gap:3px;min-height:110px">
          <div style="width:40px;height:10px;background:#9CA3AF;border-radius:2px" />
          {out.map(p => <div style={`width:${p >= 10 ? 16 : 11}px;height:${40 + p * 2.6}px;background:${PLATE_COLORS[p]};border-radius:3px;border:1px solid rgba(0,0,0,.15)`} />)}
          <div style="width:14px;height:18px;background:#6B7280;border-radius:2px" />
        </div>
        <div class="center" style="margin-top:10px">{out.length ? <>Per lato: <b>{out.map(p => fmt(p)).join(' + ')}</b> kg</> : 'Solo bilanciere'}</div>
        {Math.abs(real - t) > 0.01 && t > bar && <div class="center sub">Più vicino possibile: {fmt(real)} kg</div>}
      </div>
    </>
  )
}

function OneRmCalc() {
  const [kg, setKg] = useState('80')
  const [reps, setReps] = useState('8')
  const max = e1rm(num(kg) || 0, parseInt(reps) || 0)
  return (
    <>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div><label class="lbl" style="margin-top:0">Peso (kg)</label><input class="field" inputMode="decimal" value={kg} onInput={e => setKg(e.target.value)} /></div>
        <div><label class="lbl" style="margin-top:0">Ripetizioni</label><input class="field" inputMode="numeric" value={reps} onInput={e => setReps(e.target.value)} /></div>
      </div>
      <div class="center" style="margin:16px 0 8px"><div class="sub">Massimale stimato (Epley)</div><div style="font-size:34px;font-weight:700">{fmt(max, 1)} kg</div></div>
      <div class="card" style="padding:4px 14px">
        {[[95, 2], [90, 3], [85, 5], [80, 7], [75, 9], [70, 11], [65, 14], [60, 17]].map(([p, r]) => (
          <div class="list-item" style="padding:8px 0"><span class="grow">{p}%</span><span class="sub" style="width:80px">~{r} rip</span><b>{fmt(Math.round(max * p / 100 / 1.25) * 1.25)} kg</b></div>
        ))}
      </div>
    </>
  )
}
