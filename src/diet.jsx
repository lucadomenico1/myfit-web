import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { Icon } from './icons.jsx'
import { Sheet, Confirm, Empty, Spinner, Stepper, toast } from './ui.jsx'
import { Ring, MacroBar, BarChart } from './charts.jsx'
import { useAppState, update, getState, dayKey, addDays, keyLabel, num, fmt, fmtInt, uid } from './store.js'
import { MEALS, NUTRIENTS, scale, per100, totals, searchFoods, offSearch, offBarcode } from './food.js'
import { GOALS, ACTIVITY, adaptiveTdee, adjustGoals } from './trends.js'
import { weightPoints } from './body.jsx'

const C = { p: '#2563EB', c: '#F59E0B', f: '#E5484D' }
const DEFAULT_GOALS = { kcal: 2200, protein: 140, carbs: 250, fat: 70 }

export const goalsOf = s => s.diet.goals || DEFAULT_GOALS
const dayOf = (s, k) => s.diet.days[k] || { entries: [], water: 0, note: '' }

function updDay(k, fn) {
  update(st => {
    const d = st.diet.days[k] || { entries: [], water: 0, note: '' }
    fn(d)
    if (!d.entries.length && !d.water && !d.note) delete st.diet.days[k]; else st.diet.days[k] = d
  })
}

/** Aggiunge una voce al diario e ricorda l'alimento tra i recenti */
function addEntry(day, meal, food, grams, portion) {
  const e = { id: uid(), meal, name: food.n, brand: food.b || '', grams, portion: portion || null, per: per100(food), ...scale(food, grams) }
  updDay(day, d => { d.entries.push(e) })
  update(st => {
    const r = (st.diet.recent || []).filter(x => x.n !== food.n)
    st.diet.recent = [{ ...food }, ...r].slice(0, 40)
  })
}

// =====================================================================
// Tab Dieta
// =====================================================================

export function DietTab() {
  const s = useAppState()
  const [day, setDay] = useState(dayKey())
  const [adding, setAdding] = useState(null) // nome pasto
  const [edit, setEdit] = useState(null)
  const [mealMenu, setMealMenu] = useState(null)
  const [saveMeal, setSaveMeal] = useState(null)
  const [goalsOpen, setGoalsOpen] = useState(false)
  const [tdee, setTdee] = useState(false)
  const [history, setHistory] = useState(false)
  const [note, setNote] = useState(false)
  const d = dayOf(s, day)
  const g = goalsOf(s)
  const t = totals(d.entries)
  const left = g.kcal - t.k
  const today = dayKey()

  return (
    <div class="page">
      <div class="head">
        <h1>Dieta</h1>
        <div class="row" style="gap:2px">
          <button class="icon-btn" onClick={() => setHistory(true)} aria-label="Andamento"><Icon name="history" size={21} /></button>
          <button class="icon-btn" onClick={() => setGoalsOpen(true)} aria-label="Obiettivi"><Icon name="edit" size={20} /></button>
        </div>
      </div>

      <div class="row" style="margin-bottom:12px">
        <button class="icon-btn" onClick={() => setDay(addDays(day, -1))} aria-label="Giorno prima"><Icon name="back" /></button>
        <button class="grow center" style="font-weight:600" onClick={() => setDay(today)}>
          {day === today ? 'Oggi' : day === addDays(today, -1) ? 'Ieri' : keyLabel(day, { weekday: 'long', day: 'numeric', month: 'long' })}
        </button>
        <button class="icon-btn" disabled={day >= today} style={day >= today ? 'opacity:.3' : ''} onClick={() => setDay(addDays(day, 1))} aria-label="Giorno dopo"><Icon name="chevron" /></button>
      </div>

      <div class="card">
        <div class="row" style="gap:16px">
          <Ring value={t.k} max={g.kcal} size={118}>
            <div style="font-size:22px;font-weight:700">{fmtInt(Math.abs(left))}</div>
            <div class="sub small">{left >= 0 ? 'rimanenti' : 'in più'}</div>
          </Ring>
          <div class="grow">
            <div class="sub">Mangiate</div><div style="font-weight:700;font-size:18px">{fmtInt(t.k)} <span class="sub" style="font-weight:400">/ {fmtInt(g.kcal)} kcal</span></div>
            <MacroBar label="Proteine" value={t.p} goal={g.protein} color={C.p} />
            <MacroBar label="Carboidrati" value={t.c} goal={g.carbs} color={C.c} />
            <MacroBar label="Grassi" value={t.f} goal={g.fat} color={C.f} />
          </div>
        </div>
        {!s.diet.goals && <button class="btn soft block sm" style="margin-top:14px" onClick={() => setTdee(true)}>Calcola TDEE e obiettivi</button>}
      </div>

      <AdaptiveCard onOpenTdee={() => setTdee(true)} />

      <div class="stack" style="margin-top:12px">
        {MEALS.map(meal => {
          const es = d.entries.filter(e => e.meal === meal)
          const mt = totals(es)
          return (
            <div class="card" style="padding:14px" key={meal}>
              <div class="row">
                <div class="grow"><h2>{meal}</h2>{es.length > 0 && <div class="sub">{fmtInt(mt.k)} kcal · P {fmt(mt.p, 0)} · C {fmt(mt.c, 0)} · G {fmt(mt.f, 0)}</div>}</div>
                <button class="icon-btn" onClick={() => setMealMenu(meal)} aria-label="Opzioni pasto"><Icon name="more" size={20} /></button>
                <button class="icon-btn" style="background:var(--accent-soft);color:var(--accent)" onClick={() => setAdding(meal)} aria-label={`Aggiungi a ${meal}`}><Icon name="plus" size={20} /></button>
              </div>
              {es.map(e => (
                <button class="list-item" style="width:100%;text-align:left;padding:10px 0" onClick={() => setEdit(e)}>
                  <div class="grow"><div class="ellipsis">{e.name}</div><div class="sub">{entryAmount(e)}</div></div>
                  <span class="muted">{fmtInt(e.k)}</span>
                </button>
              ))}
            </div>
          )
        })}
      </div>

      <WaterCard day={day} ml={d.water || 0} goal={s.diet.waterGoal || 2500} />
      <MicroCard t={t} />

      <button class="card row" style="width:100%;text-align:left;margin-top:12px" onClick={() => setNote(true)}>
        <Icon name="edit" size={19} style="color:var(--sub)" /><div class="grow">{d.note ? <span style="white-space:pre-wrap">{d.note}</span> : <span class="muted">Aggiungi una nota al giorno</span>}</div>
      </button>
      <button class="btn ghost block" style="margin-top:12px" onClick={() => setTdee(true)}>Calcola TDEE</button>

      {adding && <FoodSearch meal={adding} day={day} onClose={() => setAdding(null)} />}
      {edit && <EditEntry day={day} entry={edit} onClose={() => setEdit(null)} />}
      {mealMenu && (
        <Sheet onClose={() => setMealMenu(null)} title={mealMenu}>
          <button class="list-item" style="width:100%" onClick={() => {
            const y = dayOf(getState(), addDays(day, -1)).entries.filter(e => e.meal === mealMenu)
            if (!y.length) toast('Ieri non c\'era niente in questo pasto')
            else { updDay(day, dd => { y.forEach(e => dd.entries.push({ ...e, id: uid() })) }); toast(`Copiat${y.length === 1 ? 'o 1 alimento' : `i ${y.length} alimenti`}`) }
            setMealMenu(null)
          }}><Icon name="history" size={20} /> Copia da ieri</button>
          <button class="list-item" style="width:100%" disabled={!d.entries.some(e => e.meal === mealMenu)} onClick={() => { setSaveMeal(mealMenu); setMealMenu(null) }}>
            <Icon name="plus" size={20} /> Salva come pasto</button>
          <button class="list-item" style="width:100%;color:var(--red)" onClick={() => { updDay(day, dd => { dd.entries = dd.entries.filter(e => e.meal !== mealMenu) }); setMealMenu(null) }}>
            <Icon name="trash" size={20} /> Svuota il pasto</button>
        </Sheet>
      )}
      {saveMeal && <SaveMealSheet entries={d.entries.filter(e => e.meal === saveMeal)} meal={saveMeal} onClose={() => setSaveMeal(null)} />}
      {goalsOpen && <GoalsSheet onClose={() => setGoalsOpen(false)} onTdee={() => { setGoalsOpen(false); setTdee(true) }} />}
      {tdee && <TdeeSheet onClose={() => setTdee(false)} />}
      {history && <HistorySheet onClose={() => setHistory(false)} />}
      {note && <NoteSheet day={day} value={d.note || ''} onClose={() => setNote(false)} />}
    </div>
  )
}

const entryAmount = e => e.portion ? `${fmt(e.portion.count)} × ${e.portion.n} · ${fmt(e.grams, 0)} g` : `${fmt(e.grams, 0)} g`

function WaterCard({ day, ml, goal }) {
  const glasses = Math.max(4, Math.min(16, Math.round(goal / 250)))
  const filled = Math.min(glasses, Math.floor(ml / 250))
  return (
    <div class="card" style="margin-top:12px">
      <div class="row"><h2 class="grow">💧 Acqua</h2><span><b>{fmt(ml / 1000, 2)}</b> <span class="muted">/ {fmt(goal / 1000, 1)} L</span></span></div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px">
        {Array.from({ length: glasses }, (_, i) => (
          <button onClick={() => updDay(day, d => { d.water = (d.water || 0) + 250 })} aria-label="Aggiungi un bicchiere"
            style={`width:28px;height:36px;border-radius:5px 5px 9px 9px;border:2px solid #38BDF8;background:${i < filled ? '#38BDF8' : 'transparent'}`} />
        ))}
      </div>
      <div class="row" style="margin-top:12px;gap:6px">
        {[250, 330, 500, 750].map(q => <button class="chip grow" style="padding:0 6px" onClick={() => updDay(day, d => { d.water = (d.water || 0) + q })}>+{q} ml</button>)}
        <button class="chip" disabled={!ml} onClick={() => updDay(day, d => { d.water = Math.max(0, (d.water || 0) - 250) })} aria-label="Togli 250 ml">−</button>
      </div>
    </div>
  )
}

function MicroCard({ t }) {
  const [open, setOpen] = useState(false)
  const rows = [['Fibre', t.fi, 'g', 30], ['Zuccheri', t.su, 'g', 50], ['Grassi saturi', t.sa, 'g', 20], ['Sodio', t.na, 'mg', 2000], ['Carboidrati netti', Math.max(0, t.c - t.fi), 'g', null]]
  return (
    <div class="card" style="margin-top:12px">
      <button class="row" style="width:100%" onClick={() => setOpen(!open)}><h2 class="grow" style="text-align:left">Altri valori</h2><Icon name={open ? 'up' : 'down'} size={18} /></button>
      {open && rows.map(([l, v, u, ref]) => (
        <div style="margin-top:10px">
          <div class="row" style="justify-content:space-between;font-size:14px"><span>{l}</span><span class="muted">{fmt(v, 0)} {u}{ref ? ` · rif. ${ref === 30 ? 'min. ' : 'max '}${ref} ${u}` : ''}</span></div>
          {ref && <div class="progress" style="margin-top:4px;height:5px"><div style={`width:${Math.min(100, v / ref * 100)}%;background:${ref === 30 ? 'var(--green)' : v > ref ? 'var(--red)' : 'var(--amber)'}`} /></div>}
        </div>
      ))}
    </div>
  )
}

function NoteSheet({ day, value, onClose }) {
  const [v, setV] = useState(value)
  return (
    <Sheet onClose={onClose} title="Nota del giorno">
      <textarea class="field" value={v} onInput={e => setV(e.target.value)} placeholder="Es. pranzo fuori, giorno di riposo…" />
      <button class="btn block" style="margin-top:12px" onClick={() => { updDay(day, d => { d.note = v.trim() }); onClose() }}>Salva</button>
    </Sheet>
  )
}

// =====================================================================
// Ricerca alimenti
// =====================================================================

/** mode: 'log' (aggiunge al diario) o 'pick' (restituisce alimento e grammi, per le ricette) */
function FoodSearch({ meal, day, onClose, mode = 'log', onPick }) {
  const s = useAppState()
  const [tab, setTab] = useState('cerca')
  const [q, setQ] = useState('')
  const [online, setOnline] = useState(null) // null | 'loading' | [] | errore
  const [chosen, setChosen] = useState(null)
  const [scan, setScan] = useState(false)
  const [create, setCreate] = useState(false)
  const local = useMemo(() => searchFoods(q, s.diet.foods), [q, s.diet.foods])
  useEffect(() => { setOnline(null) }, [q])
  const searchOnline = async () => {
    setOnline('loading')
    try { setOnline(await offSearch(q.trim())) } catch (e) { setOnline(e.message || 'Errore') }
  }
  const pick = (food, grams, portion) => {
    if (mode === 'pick') { onPick(food, grams); return }
    addEntry(day, meal, food, grams, portion)
    toast(`${food.n} aggiunto`)
    setChosen(null)
  }
  const list = q.trim() ? local : (s.diet.recent || [])

  return (
    <Sheet full onClose={onClose} title={mode === 'pick' ? 'Aggiungi ingrediente' : `Aggiungi a ${meal}`}>
      {mode === 'log' && <div class="seg">
        <button class={tab === 'cerca' ? 'on' : ''} onClick={() => setTab('cerca')}>Alimenti</button>
        <button class={tab === 'pasti' ? 'on' : ''} onClick={() => setTab('pasti')}>Pasti salvati</button>
        <button class={tab === 'ricette' ? 'on' : ''} onClick={() => setTab('ricette')}>Ricette</button>
      </div>}

      {tab === 'cerca' && <>
        <div class="row">
          <div class="grow" style="position:relative">
            <input class="field" placeholder="Cerca alimento" value={q} onInput={e => setQ(e.target.value)} style="padding-left:40px" />
            <span style="position:absolute;left:12px;top:13px;color:var(--sub)"><Icon name="search" size={20} /></span>
          </div>
          <button class="icon-btn" style="width:48px;height:48px;background:var(--accent-soft);color:var(--accent)" onClick={() => setScan(true)} aria-label="Scansiona codice a barre"><BarcodeIcon /></button>
        </div>
        <div style="overflow-y:auto;flex:1;margin-top:6px">
          {!q.trim() && list.length > 0 && <div class="sub" style="margin:8px 2px 0">Recenti</div>}
          {list.map(f => <FoodRow f={f} onClick={() => setChosen(f)} />)}
          {q.trim() && (
            online === null ? <button class="btn soft block" style="margin:12px 0" onClick={searchOnline}><Icon name="search" size={18} /> Cerca "{q.trim()}" online</button>
              : online === 'loading' ? <Spinner />
                : Array.isArray(online) ? <>
                  <div class="sub" style="margin:12px 2px 0">Da Open Food Facts</div>
                  {online.length === 0 && <div class="sub" style="padding:10px 2px">Nessun prodotto trovato</div>}
                  {online.map(f => <FoodRow f={f} onClick={() => setChosen(f)} />)}
                </> : <div class="error">{online}</div>
          )}
          {!q.trim() && !list.length && <Empty icon="search" title="Cerca un alimento" text="188 alimenti disponibili anche offline, più milioni di prodotti online o con il codice a barre." />}
          <button class="btn ghost block" style="margin:12px 0" onClick={() => setCreate(true)}><Icon name="plus" size={18} /> Crea alimento</button>
        </div>
      </>}
      {tab === 'pasti' && <SavedMealsList day={day} meal={meal} onDone={onClose} />}
      {tab === 'ricette' && <RecipesList day={day} meal={meal} onDone={onClose} />}

      {chosen && <AmountSheet food={chosen} onClose={() => setChosen(null)} onConfirm={pick} ok={mode === 'pick' ? 'Aggiungi alla ricetta' : 'Aggiungi'} />}
      {scan && <ScannerSheet onClose={() => setScan(false)} onFound={f => { setScan(false); setChosen(f) }} onMissing={code => { setScan(false); setCreate({ code }) }} />}
      {create && <CreateFood initial={create === true ? {} : create} name={q} onClose={() => setCreate(false)} onDone={f => { setCreate(false); setChosen(f) }} />}
    </Sheet>
  )
}

const BarcodeIcon = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M10 8v8M13 8v8M17 8v8" /></svg>

function FoodRow({ f, onClick }) {
  return (
    <button class="list-item" style="width:100%;text-align:left" onClick={onClick}>
      <div class="grow">
        <div class="ellipsis">{f.n}</div>
        <div class="sub ellipsis">{f.b ? f.b + ' · ' : ''}{fmtInt(f.k)} kcal · P {fmt(f.p)} · C {fmt(f.c)} · G {fmt(f.f)} <span style="opacity:.7">/100 g</span></div>
      </div>
      {f.src === 'custom' && <span class="sub small">mio</span>}
    </button>
  )
}

/** Quantità in grammi o in porzioni (es. 2 uova) */
function AmountSheet({ food, onClose, onConfirm, ok = 'Aggiungi', initial, onDelete }) {
  const s = useAppState()
  const custom = s.diet.foods.find(x => x.n === food.n)
  const serving = (custom?.sn && custom?.sg) ? { n: custom.sn, g: custom.sg } : (food.sn && food.sg ? { n: food.sn, g: food.sg } : null)
  const [unit, setUnit] = useState(initial?.portion ? 'portion' : serving ? 'portion' : 'g')
  const [amount, setAmount] = useState(initial ? String(initial.portion ? initial.portion.count : initial.grams).replace('.', ',') : serving ? '1' : '100')
  const [newPortion, setNewPortion] = useState(false)
  const a = num(amount) || 0
  const grams = unit === 'portion' && serving ? a * serving.g : a
  const v = scale(food, grams)
  return (
    <Sheet onClose={onClose} title={food.n}>
      {food.b && <div class="sub" style="margin-top:-6px;margin-bottom:8px">{food.b}</div>}
      <div class="row">
        <input class="field grow" inputMode="decimal" value={amount} onInput={e => setAmount(e.target.value)} onFocus={e => e.target.select()} style="font-size:20px;font-weight:600;text-align:center" />
        {serving && <div class="seg" style="margin:0;width:200px">
          <button class={unit === 'portion' ? 'on' : ''} onClick={() => { setUnit('portion'); setAmount('1') }}>{serving.n}</button>
          <button class={unit === 'g' ? 'on' : ''} onClick={() => { setUnit('g'); setAmount(String(Math.round(grams || 100))) }}>g</button>
        </div>}
      </div>
      {unit === 'portion' && serving && <div class="chips" style="margin-top:10px">{[0.5, 1, 2, 3, 4].map(n => <button class={'chip' + (a === n ? ' on' : '')} onClick={() => setAmount(String(n).replace('.', ','))}>{fmt(n)}</button>)}</div>}
      <div class="sub center" style="margin-top:8px">{unit === 'portion' && serving ? `1 ${serving.n} = ${fmt(serving.g)} g · totale ${fmt(grams, 0)} g` : ''}</div>
      <div class="stats">
        <div class="stat"><b>{fmtInt(v.k)}</b><span>kcal</span></div>
        <div class="stat"><b style={`color:${C.p}`}>{fmt(v.p)}</b><span>Proteine</span></div>
        <div class="stat"><b style={`color:${C.c}`}>{fmt(v.c)}</b><span>Carbo</span></div>
        <div class="stat"><b style={`color:${C.f}`}>{fmt(v.f)}</b><span>Grassi</span></div>
      </div>
      {!serving && <button class="sub" style="margin-top:12px" onClick={() => setNewPortion(true)}>+ Imposta una porzione (es. 1 uovo = 50 g)</button>}
      <button class="btn block" style="margin-top:16px" disabled={!grams} onClick={() => onConfirm(food, grams, unit === 'portion' && serving ? { n: serving.n, g: serving.g, count: a } : null)}>{ok}</button>
      {onDelete && <button class="btn danger block" onClick={onDelete}>Elimina dal diario</button>}
      {newPortion && <PortionSheet food={food} onClose={() => setNewPortion(false)} onDone={() => { setNewPortion(false); setUnit('portion'); setAmount('1') }} />}
    </Sheet>
  )
}

function PortionSheet({ food, onClose, onDone }) {
  const [n, setN] = useState('')
  const [g, setG] = useState('')
  const save = () => {
    const grams = num(g)
    if (!n.trim() || !grams) return toast('Scrivi nome e grammi della porzione')
    update(st => {
      const i = st.diet.foods.findIndex(x => x.n === food.n)
      const f = { ...(i >= 0 ? st.diet.foods[i] : { ...food, src: food.src === 'off' ? 'off' : 'custom' }), sn: n.trim(), sg: grams }
      if (i >= 0) st.diet.foods[i] = f; else st.diet.foods.push(f)
    })
    onDone()
  }
  return (
    <Sheet onClose={onClose} title="Nuova porzione">
      <label class="lbl" style="margin-top:0">Nome (es. uovo, fetta, vasetto)</label>
      <input class="field" value={n} onInput={e => setN(e.target.value)} />
      <label class="lbl">Grammi di una porzione</label>
      <input class="field" inputMode="decimal" value={g} onInput={e => setG(e.target.value)} />
      <button class="btn block" style="margin-top:14px" onClick={save}>Salva</button>
    </Sheet>
  )
}

function EditEntry({ day, entry, onClose }) {
  const food = { n: entry.name, b: entry.brand, ...entry.per, ...(entry.portion ? { sn: entry.portion.n, sg: entry.portion.g } : {}) }
  return <AmountSheet food={food} initial={entry} ok="Salva" onClose={onClose}
    onDelete={() => { updDay(day, d => { d.entries = d.entries.filter(x => x.id !== entry.id) }); onClose() }} onConfirm={(f, grams, portion) => {
    updDay(day, d => { const i = d.entries.findIndex(x => x.id === entry.id); if (i >= 0) d.entries[i] = { ...d.entries[i], grams, portion, ...scale(f, grams) } })
    onClose()
  }} />
}

function CreateFood({ initial = {}, name, onClose, onDone }) {
  const [v, setV] = useState({ n: name || '', b: '', k: '', p: '', c: '', f: '', fi: '', su: '', sa: '', na: '', sn: '', sg: '', code: initial.code || '' })
  const set = (k, x) => setV({ ...v, [k]: x })
  const save = () => {
    if (!v.n.trim() || num(v.k) == null) return toast('Servono almeno nome e calorie')
    const f = { n: v.n.trim(), b: v.b.trim(), src: 'custom', code: v.code || null }
    NUTRIENTS.forEach(k => { f[k] = num(v[k]) || 0 })
    if (v.sn.trim() && num(v.sg)) { f.sn = v.sn.trim(); f.sg = num(v.sg) }
    update(st => { st.diet.foods = [...st.diet.foods.filter(x => x.n !== f.n), f] })
    onDone(f)
  }
  const F = ({ k, l }) => <div><label class="lbl">{l}</label><input class="field" inputMode="decimal" value={v[k]} onInput={e => set(k, e.target.value)} /></div>
  return (
    <Sheet onClose={onClose} title="Nuovo alimento">
      {initial.code && <div class="banner">Codice {initial.code} non trovato online: inserisci i valori dell'etichetta e la prossima volta lo riconosco.</div>}
      <input class="field" placeholder="Nome" value={v.n} onInput={e => set('n', e.target.value)} />
      <input class="field" style="margin-top:8px" placeholder="Marca (facoltativa)" value={v.b} onInput={e => set('b', e.target.value)} />
      <div class="sub" style="margin-top:12px">Valori per 100 g</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 10px">
        {F({ k: 'k', l: 'Calorie (kcal)' })}{F({ k: 'p', l: 'Proteine (g)' })}{F({ k: 'c', l: 'Carboidrati (g)' })}{F({ k: 'f', l: 'Grassi (g)' })}
        {F({ k: 'fi', l: 'Fibre (g)' })}{F({ k: 'su', l: 'Zuccheri (g)' })}{F({ k: 'sa', l: 'Saturi (g)' })}{F({ k: 'na', l: 'Sodio (mg)' })}
      </div>
      <div class="sub" style="margin-top:12px">Porzione (facoltativa)</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 10px">
        <div><label class="lbl">Nome (es. barretta)</label><input class="field" value={v.sn} onInput={e => set('sn', e.target.value)} /></div>
        {F({ k: 'sg', l: 'Grammi' })}
      </div>
      <button class="btn block" style="margin-top:16px" onClick={save}>Crea</button>
    </Sheet>
  )
}

// ---------------------------------------------------------------------
// Scanner codici a barre (su iPhone usa la versione inclusa nell'app)
// ---------------------------------------------------------------------

async function getDetector() {
  if ('BarcodeDetector' in window) {
    try { const f = await window.BarcodeDetector.getSupportedFormats(); if (f.includes('ean_13')) return new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] }) } catch { }
  }
  const mod = await import('barcode-detector/ponyfill')
  mod.setZXingModuleOverrides({ locateFile: (p) => import.meta.env.BASE_URL + p })
  return new mod.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] })
}

function ScannerSheet({ onClose, onFound, onMissing }) {
  const s = useAppState()
  const video = useRef(null)
  const [err, setErr] = useState(null)
  const [status, setStatus] = useState('Inquadra il codice a barre')
  const [manual, setManual] = useState('')
  const lookup = async code => {
    const mine = s.diet.foods.find(f => f.code === code)
    if (mine) return onFound(mine)
    setStatus(`Cerco ${code}…`)
    try { const f = await offBarcode(code); f ? onFound(f) : onMissing(code) } catch (e) { setErr(e.message) }
  }
  useEffect(() => {
    let stream, timer, dead = false
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false })
        if (dead) return stream.getTracks().forEach(t => t.stop())
        video.current.srcObject = stream
        await video.current.play()
        const det = await getDetector()
        const tick = async () => {
          if (dead) return
          try {
            const codes = await det.detect(video.current)
            if (codes.length) { dead = true; stream.getTracks().forEach(t => t.stop()); try { navigator.vibrate?.(80) } catch { } ; return lookup(codes[0].rawValue) }
          } catch { }
          timer = setTimeout(tick, 250)
        }
        tick()
      } catch (e) {
        setErr(e?.name === 'NotAllowedError' ? 'Permesso fotocamera negato. Puoi scrivere il codice qui sotto.' : 'Fotocamera non disponibile. Puoi scrivere il codice qui sotto.')
      }
    })()
    return () => { dead = true; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()) }
  }, [])
  return (
    <Sheet onClose={onClose} title="Codice a barre">
      <div style="position:relative;border-radius:16px;overflow:hidden;background:#000;aspect-ratio:4/3">
        <video ref={video} playsInline muted style="width:100%;height:100%;object-fit:cover" />
        <div style="position:absolute;left:12%;right:12%;top:38%;bottom:38%;border:3px solid rgba(255,255,255,.9);border-radius:12px" />
      </div>
      <div class="center sub" style="margin-top:8px">{status}</div>
      {err && <div class="error center">{err}</div>}
      <div class="row" style="margin-top:12px">
        <input class="field grow" inputMode="numeric" placeholder="Oppure scrivi il codice" value={manual} onInput={e => setManual(e.target.value.replace(/\D/g, ''))} />
        <button class="btn" disabled={manual.length < 8} onClick={() => lookup(manual)}>Cerca</button>
      </div>
    </Sheet>
  )
}

// ---------------------------------------------------------------------
// Pasti salvati e ricette
// ---------------------------------------------------------------------

function SaveMealSheet({ entries, meal, onClose }) {
  const [name, setName] = useState(meal === 'Colazione' ? 'Colazione tipo' : '')
  return (
    <Sheet onClose={onClose} title="Salva come pasto">
      <p class="sub" style="margin-top:0">{entries.length} alimenti · {fmtInt(totals(entries).k)} kcal. Lo ritrovi in "Pasti salvati" quando aggiungi un alimento.</p>
      <input class="field" placeholder="Nome del pasto" value={name} onInput={e => setName(e.target.value)} />
      <button class="btn block" style="margin-top:12px" disabled={!name.trim()} onClick={() => {
        update(st => { st.diet.savedMeals = [...st.diet.savedMeals, { id: uid(), name: name.trim(), items: entries.map(({ id, meal: _m, ...rest }) => rest) }] })
        toast('Pasto salvato'); onClose()
      }}>Salva</button>
    </Sheet>
  )
}

function SavedMealsList({ day, meal, onDone }) {
  const s = useAppState()
  const [del, setDel] = useState(null)
  if (!s.diet.savedMeals.length) return <Empty icon="info" title="Nessun pasto salvato" text={'Nel diario, dal menu ⋯ di un pasto, scegli "Salva come pasto".'} />
  return (
    <div style="overflow-y:auto;flex:1">
      {s.diet.savedMeals.map(m => {
        const t = totals(m.items)
        return (
          <div class="list-item">
            <div class="grow"><div>{m.name}</div><div class="sub ellipsis">{fmtInt(t.k)} kcal · {m.items.map(i => i.name).join(', ')}</div></div>
            <button class="icon-btn" style="color:var(--sub)" onClick={() => setDel(m)} aria-label="Elimina"><Icon name="trash" size={18} /></button>
            <button class="btn sm" onClick={() => { updDay(day, d => { m.items.forEach(i => d.entries.push({ ...i, id: uid(), meal })) }); toast(`${m.name} aggiunto`); onDone() }}>Aggiungi</button>
          </div>
        )
      })}
      {del && <Confirm title={`Eliminare "${del.name}"?`} ok="Elimina" danger onClose={() => setDel(null)} onOk={() => update(st => { st.diet.savedMeals = st.diet.savedMeals.filter(x => x.id !== del.id) })} />}
    </div>
  )
}

function RecipesList({ day, meal, onDone }) {
  const s = useAppState()
  const [edit, setEdit] = useState(null)
  const [log, setLog] = useState(null)
  return (
    <div style="overflow-y:auto;flex:1">
      {s.diet.recipes.length === 0 && <Empty icon="info" title="Nessuna ricetta" text="Crea una ricetta con i suoi ingredienti: poi aggiungi le porzioni che mangi." />}
      {s.diet.recipes.map(r => {
        const t = totals(r.items), per = t.k / (r.servings || 1)
        return (
          <div class="list-item">
            <button class="grow" style="text-align:left" onClick={() => setEdit(r)}><div>{r.name}</div><div class="sub">{r.servings} porzioni · {fmtInt(per)} kcal a porzione</div></button>
            <button class="btn sm" onClick={() => setLog(r)}>Aggiungi</button>
          </div>
        )
      })}
      <button class="btn ghost block" style="margin:12px 0" onClick={() => setEdit({})}><Icon name="plus" size={18} /> Nuova ricetta</button>
      {edit && <RecipeEditor recipe={edit} onClose={() => setEdit(null)} />}
      {log && <AmountSheet food={recipeFood(log)} onClose={() => setLog(null)} onConfirm={(f, g, p) => { addEntry(day, meal, f, g, p); toast(`${log.name} aggiunta`); onDone() }} />}
    </div>
  )
}

/** Una ricetta diventa un "alimento" con la porzione = peso totale / porzioni */
function recipeFood(r) {
  const t = totals(r.items)
  const grams = r.items.reduce((a, i) => a + i.grams, 0) || 100
  const f = { n: r.name, sn: 'porzione', sg: grams / (r.servings || 1), src: 'recipe' }
  NUTRIENTS.forEach(k => { f[k] = t[k] / grams * 100 })
  return f
}

function RecipeEditor({ recipe, onClose }) {
  const [name, setName] = useState(recipe.name || '')
  const [servings, setServings] = useState(recipe.servings || 2)
  const [items, setItems] = useState(recipe.items || [])
  const [note, setNote] = useState(recipe.note || '')
  const [adding, setAdding] = useState(false)
  const [del, setDel] = useState(false)
  const t = totals(items)
  const save = () => {
    if (!name.trim() || !items.length) return toast('Servono nome e almeno un ingrediente')
    update(st => {
      const r = { id: recipe.id || uid(), name: name.trim(), servings, items, note: note.trim() }
      const i = st.diet.recipes.findIndex(x => x.id === r.id)
      if (i >= 0) st.diet.recipes[i] = r; else st.diet.recipes.push(r)
    })
    onClose()
  }
  return (
    <Sheet full onClose={onClose} title={recipe.id ? 'Modifica ricetta' : 'Nuova ricetta'} right={<button class="btn sm" onClick={save}>Salva</button>}>
      <div style="overflow-y:auto;flex:1">
        <input class="field" placeholder="Nome (es. Pasta al tonno)" value={name} onInput={e => setName(e.target.value)} />
        <div class="row" style="justify-content:space-between;margin-top:12px"><span>Porzioni</span><Stepper value={servings} min={1} max={20} onChange={setServings} /></div>
        <div class="stats">
          <div class="stat"><b>{fmtInt(t.k / servings)}</b><span>kcal/porz.</span></div>
          <div class="stat"><b>{fmt(t.p / servings, 0)}</b><span>Prot.</span></div>
          <div class="stat"><b>{fmt(t.c / servings, 0)}</b><span>Carbo</span></div>
          <div class="stat"><b>{fmt(t.f / servings, 0)}</b><span>Grassi</span></div>
        </div>
        <div class="sub" style="margin:14px 2px 4px;font-weight:600">Ingredienti</div>
        {items.map((it, i) => (
          <div class="list-item"><div class="grow"><div class="ellipsis">{it.name}</div><div class="sub">{fmt(it.grams, 0)} g · {fmtInt(it.k)} kcal</div></div>
            <button class="icon-btn" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label="Rimuovi"><Icon name="x" size={18} /></button></div>
        ))}
        <button class="btn soft block" style="margin-top:10px" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> Aggiungi ingrediente</button>
        <label class="lbl">Note / preparazione</label>
        <textarea class="field" value={note} onInput={e => setNote(e.target.value)} />
        {recipe.id && <button class="btn danger block" style="margin-top:10px" onClick={() => setDel(true)}>Elimina ricetta</button>}
      </div>
      {adding && <FoodSearch mode="pick" onClose={() => setAdding(false)} onPick={(f, g) => { setItems([...items, { name: f.n, grams: g, per: per100(f), ...scale(f, g) }]); setAdding(false) }} />}
      {del && <Confirm title="Eliminare la ricetta?" ok="Elimina" danger onClose={() => setDel(false)} onOk={() => { update(st => { st.diet.recipes = st.diet.recipes.filter(x => x.id !== recipe.id) }); onClose() }} />}
    </Sheet>
  )
}

// =====================================================================
// Obiettivi, TDEE, TDEE adattivo, andamento
// =====================================================================

function GoalsSheet({ onClose, onTdee }) {
  const s = useAppState()
  const g = goalsOf(s)
  const [v, setV] = useState({ protein: String(g.protein), carbs: String(g.carbs), fat: String(g.fat), water: String(s.diet.waterGoal || 2500) })
  const kcal = Math.round((num(v.protein) || 0) * 4 + (num(v.carbs) || 0) * 4 + (num(v.fat) || 0) * 9)
  const save = () => {
    update(st => {
      st.diet.goals = { kcal, protein: Math.round(num(v.protein) || 0), carbs: Math.round(num(v.carbs) || 0), fat: Math.round(num(v.fat) || 0) }
      st.diet.waterGoal = Math.round(num(v.water) || 2500)
    })
    onClose()
  }
  const F = (k, l) => <div><label class="lbl">{l}</label><input class="field" inputMode="numeric" value={v[k]} onInput={e => setV({ ...v, [k]: e.target.value })} /></div>
  return (
    <Sheet onClose={onClose} title="Obiettivi giornalieri">
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0 8px">{F('protein', 'Proteine g')}{F('carbs', 'Carbo g')}{F('fat', 'Grassi g')}</div>
      <div class="card center" style="margin-top:12px;padding:12px"><div class="sub">Calorie (dai macro)</div><div style="font-size:24px;font-weight:700">{fmtInt(kcal)} kcal</div>
        <div class="sub small">P {kcal ? Math.round((num(v.protein) || 0) * 4 / kcal * 100) : 0}% · C {kcal ? Math.round((num(v.carbs) || 0) * 4 / kcal * 100) : 0}% · G {kcal ? Math.round((num(v.fat) || 0) * 9 / kcal * 100) : 0}%</div></div>
      {F('water', 'Acqua (ml al giorno)')}
      <button class="btn block" style="margin-top:14px" onClick={save}>Salva</button>
      <button class="btn ghost block" style="margin-top:8px" onClick={onTdee}>Calcola dal TDEE</button>
    </Sheet>
  )
}

function TdeeSheet({ onClose }) {
  const s = useAppState()
  const p = s.diet.profile || {}
  const wPts = weightPoints(s).sort((a, b) => a.day < b.day ? -1 : 1)
  const lastMetric = Object.entries(s.body.metrics).sort((a, b) => a[0] < b[0] ? 1 : -1)
  const lastW = wPts.at(-1)?.w
  const lastBf = lastMetric.find(([, m]) => m.bodyFat)?.[1].bodyFat
  const [male, setMale] = useState(p.male ?? true)
  const [age, setAge] = useState(p.age ? String(p.age) : '')
  const [height, setHeight] = useState(p.height ? String(p.height) : '')
  const [weight, setWeight] = useState(lastW ? String(lastW).replace('.', ',') : '')
  const [bf, setBf] = useState(lastBf ? String(lastBf).replace('.', ',') : '')
  const [katch, setKatch] = useState(false)
  const [act, setAct] = useState(p.activity ?? 2)
  const [goal, setGoal] = useState(p.goal ?? 2)
  const [ppk, setPpk] = useState(p.proteinPerKg ?? 2)
  const w = num(weight), h = num(height), a = parseInt(age), b = num(bf)
  const valid = w >= 30 && w <= 300 && h >= 120 && h <= 230 && a >= 14 && a <= 100
  const mifflin = valid ? 10 * w + 6.25 * h - 5 * a + (male ? 5 : -161) : 0
  const katchV = valid && b >= 3 && b <= 60 ? 370 + 21.6 * w * (1 - b / 100) : null
  const bmr = katch && katchV ? katchV : mifflin
  const tdee = bmr * ACTIVITY[act][2]
  const target = Math.round(tdee + GOALS[goal][1])
  const prot = valid ? Math.round(w * ppk) : 0, fat = valid ? Math.round(w * 0.9) : 0
  const carbs = Math.max(0, Math.round((target - prot * 4 - fat * 9) / 4))
  return (
    <Sheet full onClose={onClose} title="Calcolo fabbisogno (TDEE)">
      <div style="overflow-y:auto;flex:1">
        <AdaptiveCard compact />
        <div class="seg" style="margin-top:4px"><button class={male ? 'on' : ''} onClick={() => setMale(true)}>Uomo</button><button class={!male ? 'on' : ''} onClick={() => setMale(false)}>Donna</button></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 10px">
          <div><label class="lbl" style="margin-top:0">Età</label><input class="field" inputMode="numeric" value={age} onInput={e => setAge(e.target.value)} /></div>
          <div><label class="lbl" style="margin-top:0">Altezza (cm)</label><input class="field" inputMode="numeric" value={height} onInput={e => setHeight(e.target.value)} /></div>
          <div><label class="lbl">Peso (kg)</label><input class="field" inputMode="decimal" value={weight} onInput={e => setWeight(e.target.value)} /></div>
          <div><label class="lbl">Grasso (% opz.)</label><input class="field" inputMode="decimal" value={bf} onInput={e => setBf(e.target.value)} /></div>
        </div>
        <label class="lbl">Attività</label>
        <div class="card" style="padding:4px 14px">
          {ACTIVITY.map(([n, d], i) => (
            <button class="list-item" style="width:100%;text-align:left" onClick={() => setAct(i)}>
              <div class="grow"><div>{n}</div><div class="sub">{d}</div></div>
              <div class={'check' + (act === i ? ' on' : '')} style="width:26px;height:26px;margin:0;border-radius:13px"><Icon name="check" size={14} /></div>
            </button>
          ))}
        </div>
        <label class="lbl">Obiettivo</label>
        <div class="chips">{GOALS.map(([n], i) => <button class={'chip' + (goal === i ? ' on' : '')} onClick={() => setGoal(i)}>{n}</button>)}</div>
        <div class="row" style="justify-content:space-between;margin-top:12px"><span>Proteine per kg</span><Stepper value={ppk} min={1.2} max={3} step={0.1} label={`${fmt(ppk)} g`} onChange={v => setPpk(Math.round(v * 10) / 10)} /></div>
        {katchV && <button class="row" style="margin-top:12px;width:100%" onClick={() => setKatch(!katch)}>
          <span class="grow" style="text-align:left">Usa Katch-McArdle (con massa grassa)</span>
          <div style={`width:50px;height:30px;border-radius:15px;padding:3px;background:${katch ? 'var(--green)' : 'var(--soft)'}`}><div style={`width:24px;height:24px;border-radius:12px;background:#fff;transform:translateX(${katch ? 20 : 0}px);transition:.2s`} /></div>
        </button>}
        {valid ? (
          <div class="card" style="margin-top:14px">
            <div class="row"><div class="grow"><div class="sub">Metabolismo basale</div><b>{fmtInt(bmr)} kcal</b></div><div class="grow"><div class="sub">TDEE</div><b>{fmtInt(tdee)} kcal</b></div></div>
            <div class="center" style="margin-top:12px"><div style="font-size:32px;font-weight:700">{fmtInt(target)}</div><div class="sub">kcal al giorno · {GOALS[goal][0]}</div></div>
            <div class="stats">
              <div class="stat"><b style={`color:${C.p}`}>{prot} g</b><span>Proteine</span></div>
              <div class="stat"><b style={`color:${C.c}`}>{carbs} g</b><span>Carbo</span></div>
              <div class="stat"><b style={`color:${C.f}`}>{fat} g</b><span>Grassi</span></div>
            </div>
            {target < bmr && <div class="error small">Attenzione: l'obiettivo è sotto il metabolismo basale. Meglio un deficit più leggero.</div>}
            <button class="btn block" style="margin-top:14px" onClick={() => {
              update(st => {
                st.diet.goals = { kcal: target, protein: prot, carbs, fat }
                st.diet.profile = { male, age: a, height: Math.round(h), activity: act, goal, proteinPerKg: ppk }
                if (!st.body.metrics[dayKey()]?.weight && w !== lastW) st.body.metrics[dayKey()] = { ...(st.body.metrics[dayKey()] || {}), weight: w }
              })
              toast('Obiettivi aggiornati'); onClose()
            }}>Usa come obiettivi</button>
          </div>
        ) : <div class="sub center" style="padding:16px">Inserisci età, altezza e peso.</div>}
        <p class="sub small" style="margin-top:12px">Metabolismo basale con la formula Mifflin-St Jeor; con la % di grasso puoi usare Katch-McArdle. È una stima di partenza: dopo 2–3 settimane di diario e pesate il TDEE adattivo ti dice il tuo valore reale.</p>
      </div>
    </Sheet>
  )
}

function AdaptiveCard({ onOpenTdee, compact }) {
  const s = useAppState()
  const intake = Object.entries(s.diet.days).map(([day, d]) => ({ day, kcal: totals(d.entries).k }))
  const st = adaptiveTdee(intake, weightPoints(s), s.diet.profile?.goal ?? 2)
  const r = st.result
  const g = goalsOf(s)
  const week = dayKey().slice(0, 8)
  if (!r) {
    if (!compact) return null
    return (
      <div class="card" style="margin-bottom:12px">
        <h2>TDEE adattivo</h2>
        <p class="sub" style="margin:6px 0">Calcola il tuo fabbisogno reale da quello che mangi e da come cambia il peso.</p>
        <div class="row small" style="gap:16px"><span>Giorni registrati: <b>{st.loggedDays}/14</b></span><span>Pesate: <b>{st.weighIns}/4</b></span></div>
      </div>
    )
  }
  if (!compact && s.diet.checkinDismissed === week) return null
  const diffK = r.suggested - g.kcal
  return (
    <div class="card" style="margin-top:12px;margin-bottom:12px;border-color:var(--accent)">
      <div class="row"><h2 class="grow">TDEE adattivo</h2><span class="sub">affidabilità {r.confidence}</span></div>
      <div class="row" style="margin-top:8px">
        <div class="grow"><div style="font-size:26px;font-weight:700">{fmtInt(r.tdee)}</div><div class="sub">kcal reali al giorno</div></div>
        <div class="sub" style="text-align:right">Media mangiata {fmtInt(r.avgIntake)}<br />Peso {r.weeklyChange > 0 ? '+' : ''}{fmt(r.weeklyChange, 2)} kg/sett.</div>
      </div>
      {Math.abs(diffK) >= 50 ? <>
        <p style="margin:10px 0 0">Per <b>{r.goalName.toLowerCase()}</b> ti consiglio <b>{fmtInt(r.suggested)} kcal</b> ({diffK > 0 ? '+' : ''}{diffK} rispetto a ora). Proteine e grassi restano uguali, cambiano i carboidrati.</p>
        <div class="row" style="margin-top:10px">
          {!compact && <button class="btn ghost sm grow" onClick={() => update(x => { x.diet.checkinDismissed = week })}>Non ora</button>}
          <button class="btn sm grow" onClick={() => { update(x => { x.diet.goals = adjustGoals(g, r.suggested) }); toast('Obiettivi aggiornati') }}>Applica</button>
        </div>
      </> : <p class="sub" style="margin:10px 0 0">I tuoi obiettivi sono già in linea. 👍</p>}
    </div>
  )
}

function HistorySheet({ onClose }) {
  const s = useAppState()
  const [range, setRange] = useState(30)
  const g = goalsOf(s)
  const today = dayKey()
  const days = Array.from({ length: range }, (_, i) => addDays(today, i - range + 1))
  const kcal = days.map(d => totals(dayOf(s, d).entries).k)
  const logged = kcal.filter(k => k > 0)
  const avg = logged.length ? logged.reduce((a, b) => a + b, 0) / logged.length : 0
  const macros = days.map(d => totals(dayOf(s, d).entries)).filter(t => t.k > 0)
  const avgOf = k => macros.length ? macros.reduce((a, t) => a + t[k], 0) / macros.length : 0
  return (
    <Sheet onClose={onClose} title="Andamento">
      <div class="seg">{[[7, '7 giorni'], [30, '30 giorni'], [90, '90 giorni']].map(([d, l]) => <button class={range === d ? 'on' : ''} onClick={() => setRange(d)}>{l}</button>)}</div>
      <div class="card">
        <BarChart values={kcal} goal={g.kcal} colorFor={v => v > g.kcal * 1.08 ? '#E5484D' : v < g.kcal * 0.85 ? '#F59E0B' : '#22C55E'}
          labels={days.map((d, i) => (range === 7 || i % Math.ceil(range / 6) === 0) ? keyLabel(d, range === 7 ? { weekday: 'narrow' } : { day: 'numeric', month: 'numeric' }) : '')} />
        <div class="sub small">Linea = obiettivo {fmtInt(g.kcal)} kcal</div>
      </div>
      <div class="stats">
        <div class="stat"><b>{fmtInt(avg)}</b><span>kcal medie</span></div>
        <div class="stat"><b>{logged.length}/{range}</b><span>Giorni registrati</span></div>
      </div>
      <div class="stats">
        <div class="stat"><b style={`color:${C.p}`}>{fmt(avgOf('p'), 0)} g</b><span>Proteine</span></div>
        <div class="stat"><b style={`color:${C.c}`}>{fmt(avgOf('c'), 0)} g</b><span>Carbo</span></div>
        <div class="stat"><b style={`color:${C.f}`}>{fmt(avgOf('f'), 0)} g</b><span>Grassi</span></div>
      </div>
    </Sheet>
  )
}
