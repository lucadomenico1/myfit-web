import { useEffect, useMemo, useState } from 'preact/hooks'
import { Icon } from './icons.jsx'
import { Sheet, Confirm, Empty, toast } from './ui.jsx'
import { LineChart } from './charts.jsx'
import { useAppState, update, dayKey, keyDate, keyLabel, num, fmt, uid } from './store.js'
import { weightTrend, weeklyRate } from './trends.js'
import { sb, errorText } from './supabase.js'
import { compressImage } from './social.js'

export const MEASURES = [
  ['weight', 'Peso', 'kg'], ['bodyFat', 'Massa grassa', '%'], ['waist', 'Vita', 'cm'], ['chest', 'Petto', 'cm'],
  ['arms', 'Braccia', 'cm'], ['thighs', 'Cosce', 'cm'], ['hips', 'Fianchi', 'cm']
]

export function weightPoints(s) {
  return Object.entries(s.body.metrics).filter(([, m]) => m.weight).map(([day, m]) => ({ day, w: m.weight }))
}

export function BodySection({ me }) {
  const s = useAppState()
  const [entry, setEntry] = useState(null)
  const [measure, setMeasure] = useState('weight')
  const [range, setRange] = useState(90)
  const pts = useMemo(() => weightPoints(s), [s.body.metrics])
  const trend = useMemo(() => weightTrend(pts), [pts])
  const rate = weeklyRate(pts)
  const last = trend.at(-1)
  const cutoff = keyDate(dayKey()).getTime() - range * 86400000
  const series = Object.entries(s.body.metrics).filter(([d, m]) => m[measure] != null && keyDate(d).getTime() >= cutoff)
    .sort((a, b) => a[0] < b[0] ? -1 : 1).map(([d, m]) => ({ x: keyDate(d).getTime(), y: m[measure] }))
  const trendSeries = measure === 'weight' ? trend.filter(p => keyDate(p.day).getTime() >= cutoff).map(p => ({ x: keyDate(p.day).getTime(), y: p.trend })) : null
  const info = MEASURES.find(m => m[0] === measure)
  const history = Object.entries(s.body.metrics).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 30)

  return (
    <div class="stack">
      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="sub">Peso di tendenza</div>
            <div style="font-size:28px;font-weight:700">{last ? `${fmt(last.trend)} kg` : '–'}</div>
            <div class="sub">{last ? `Ultima pesata ${fmt(last.w)} kg · ${keyLabel(last.day, { day: 'numeric', month: 'short' })}` : 'Pesati al mattino, a digiuno'}</div>
          </div>
          {rate != null && <div style="text-align:right">
            <div style={`font-size:18px;font-weight:700;color:${Math.abs(rate) < 0.1 ? 'var(--sub)' : rate < 0 ? 'var(--green)' : 'var(--accent)'}`}>{rate > 0 ? '+' : ''}{fmt(rate, 2)}</div>
            <div class="sub">kg / settimana</div>
          </div>}
        </div>
        <button class="btn block" style="margin-top:14px" onClick={() => setEntry(dayKey())}><Icon name="plus" size={18} /> Registra peso e misure</button>
      </div>

      <div class="card">
        <div class="chips" style="margin-bottom:10px">
          {MEASURES.map(([k, l]) => <button class={'chip' + (measure === k ? ' on' : '')} style="height:30px;font-size:13px" onClick={() => setMeasure(k)}>{l}</button>)}
        </div>
        {series.length >= 2 ? <>
          <LineChart points={series} trend={trendSeries} labels={[keyLabel(dayKey(series[0].x), { day: 'numeric', month: 'short' }), keyLabel(dayKey(series.at(-1).x), { day: 'numeric', month: 'short' })]} />
          {measure === 'weight' && <div class="sub small" style="margin-top:4px"><span style="color:var(--green)">━</span> tendenza (le oscillazioni di acqua e sale pesano poco)</div>}
        </> : <div class="sub center" style="padding:24px 0">Servono almeno 2 misurazioni di {info[1].toLowerCase()}.</div>}
        <div class="seg" style="margin:10px 0 0">
          {[[30, '1 mese'], [90, '3 mesi'], [365, '1 anno'], [99999, 'Tutto']].map(([d, l]) => <button class={range === d ? 'on' : ''} onClick={() => setRange(d)}>{l}</button>)}
        </div>
      </div>

      <Photos me={me} />

      {history.length > 0 && <>
        <div class="sub" style="margin:8px 4px 0;font-weight:600">Registrazioni</div>
        <div class="card" style="padding:4px 14px">
          {history.map(([d, m]) => (
            <button class="list-item" style="width:100%;text-align:left" onClick={() => setEntry(d)}>
              <div style="width:90px;flex:none">{keyLabel(d, { day: 'numeric', month: 'short', year: '2-digit' })}</div>
              <div class="grow sub small ellipsis">{MEASURES.filter(x => m[x[0]] != null).map(x => `${x[1]} ${fmt(m[x[0]])}${x[2] === '%' ? '%' : ''}`).join(' · ')}</div>
              <Icon name="chevron" size={16} style="color:var(--sub)" />
            </button>
          ))}
        </div>
      </>}

      {entry && <MetricEntry day={entry} onClose={() => setEntry(null)} />}
    </div>
  )
}

function MetricEntry({ day: initial, onClose }) {
  const s = useAppState()
  const [day, setDay] = useState(initial)
  const cur = s.body.metrics[day] || {}
  const [vals, setVals] = useState(() => Object.fromEntries(MEASURES.map(([k]) => [k, cur[k] != null ? String(cur[k]).replace('.', ',') : ''])))
  useEffect(() => { const c = s.body.metrics[day] || {}; setVals(Object.fromEntries(MEASURES.map(([k]) => [k, c[k] != null ? String(c[k]).replace('.', ',') : '']))) }, [day])
  const save = () => {
    const m = {}
    MEASURES.forEach(([k]) => { const v = num(vals[k]); if (v != null && v > 0) m[k] = v })
    update(st => { if (Object.keys(m).length) st.body.metrics[day] = m; else delete st.body.metrics[day] })
    onClose()
  }
  return (
    <Sheet onClose={onClose} title="Peso e misure">
      <label class="lbl" style="margin-top:0">Giorno</label>
      <input class="field" type="date" value={day} max={dayKey()} onChange={e => e.target.value && setDay(e.target.value)} />
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 10px">
        {MEASURES.map(([k, l, u]) => (
          <div><label class="lbl">{l} ({u}){k === 'weight' ? '' : ''}</label>
            <input class="field" inputMode="decimal" value={vals[k]} placeholder="–" onInput={e => setVals({ ...vals, [k]: e.target.value })} /></div>
        ))}
      </div>
      <button class="btn block" style="margin-top:16px" onClick={save}>Salva</button>
      {s.body.metrics[day] && <button class="btn danger block" onClick={() => { update(st => { delete st.body.metrics[day] }); onClose() }}>Elimina questa registrazione</button>}
    </Sheet>
  )
}

// ---------------------------------------------------------------------
// Foto dei progressi: nel bucket privato backups/<id>/progress/
// ---------------------------------------------------------------------

function Photos({ me }) {
  const s = useAppState()
  const [urls, setUrls] = useState({})
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState(null)
  const [del, setDel] = useState(null)
  const photos = [...(s.body.photos || [])].sort((a, b) => a.day < b.day ? 1 : -1)
  useEffect(() => {
    const missing = photos.filter(p => !urls[p.path]).map(p => p.path)
    if (!missing.length) return
    sb.storage.from('backups').createSignedUrls(missing, 3600).then(({ data }) => {
      if (data) setUrls(u => ({ ...u, ...Object.fromEntries(data.filter(d => d.signedUrl).map(d => [d.path, d.signedUrl])) }))
    })
  }, [photos.length])

  const add = async (file, pose) => {
    setBusy(true)
    try {
      const path = `${me}/progress/${Date.now()}.jpg`
      const { error } = await sb.storage.from('backups').upload(path, await compressImage(file), { contentType: 'image/jpeg' })
      if (error) throw error
      update(st => { st.body.photos = [...(st.body.photos || []), { id: uid(), day: dayKey(), path, pose }] })
    } catch (e) { toast(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <div class="card">
      <div class="row"><h2 class="grow">Foto dei progressi</h2><span class="sub">private</span></div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px">
        <label style="aspect-ratio:3/4;border-radius:12px;background:var(--soft);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;color:var(--accent);font-size:13px;font-weight:600">
          <Icon name="camera" size={24} />{busy ? 'Carico…' : 'Aggiungi'}
          <input type="file" accept="image/*" style="display:none" disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) add(f, 'Fronte') }} />
        </label>
        {photos.map(p => (
          <button style="aspect-ratio:3/4;border-radius:12px;overflow:hidden;background:var(--soft);position:relative" onClick={() => setView(p)}>
            {urls[p.path] && <img src={urls[p.path]} style="width:100%;height:100%;object-fit:cover" loading="lazy" />}
            <span style="position:absolute;left:6px;bottom:5px;color:#fff;font-size:11px;font-weight:600;text-shadow:0 1px 3px rgba(0,0,0,.6)">{keyLabel(p.day, { day: 'numeric', month: 'short' })}</span>
          </button>
        ))}
      </div>
      {view && (
        <Sheet onClose={() => setView(null)} title={keyLabel(view.day, { day: 'numeric', month: 'long', year: 'numeric' })}
          right={<button class="icon-btn" style="color:var(--red)" onClick={() => { setDel(view); setView(null) }} aria-label="Elimina"><Icon name="trash" size={19} /></button>}>
          {urls[view.path] && <img src={urls[view.path]} style="width:100%;border-radius:14px" />}
        </Sheet>
      )}
      {del && <Confirm title="Eliminare la foto?" ok="Elimina" danger onClose={() => setDel(null)} onOk={async () => {
        update(st => { st.body.photos = st.body.photos.filter(x => x.id !== del.id) })
        try { await sb.storage.from('backups').remove([del.path]) } catch { }
      }} />}
    </div>
  )
}
