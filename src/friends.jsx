import { useEffect, useState } from 'preact/hooks'
import { Icon } from './icons.jsx'
import { Sheet, Confirm, Avatar, Empty, Spinner, toast } from './ui.jsx'
import * as api from './social.js'
import { nameOf } from './social.js'
import { errorText } from './supabase.js'
import { useAppState, update, uid, fmt, fmtInt, dayKey, addDays, keyLabel, keyDate } from './store.js'
import { findExercise } from './muscles.js'
import { PostCard } from './socialScreens.jsx'

// =====================================================================
// Profilo di un amico
// =====================================================================

export function FriendProfile({ id, me, onClose, onOpenPost }) {
  const [d, setD] = useState(undefined)
  const [copy, setCopy] = useState(null)
  useEffect(() => { api.friendProfile(id).then(setD).catch(e => { toast(errorText(e)); setD(null) }) }, [id])
  const name = d?.profile ? nameOf(d.profile) : 'Profilo'
  const st = d?.stats

  const reactTo = async (p, emoji) => {
    const before = p.reactions || {}
    const target = !emoji || before[me] === emoji ? null : emoji
    const next = { ...before }; if (target) next[me] = target; else delete next[me]
    const apply = r => setD(x => ({ ...x, posts: x.posts.map(q => q.id === p.id ? { ...q, reactions: r, likeIds: Object.keys(r) } : q) }))
    apply(next)
    try { target ? await api.react(me, p.id, target) : await api.unlike(me, p.id) } catch (e) { apply(before); toast(errorText(e)) }
  }

  return (
    <Sheet full onClose={onClose} title={name}>
      <div style="overflow-y:auto;flex:1">
        {d === undefined ? <Spinner /> : d === null || !d.profile ? <Empty icon="info" title="Profilo non disponibile" /> : <>
          <div class="card">
            <div class="row">
              <div class="avatar" style="width:56px;height:56px;font-size:20px">{api.initials(d.profile)}</div>
              <div class="grow"><div style="font-weight:700;font-size:19px" class="ellipsis">{name}</div><div class="sub">@{d.profile.username}</div></div>
            </div>
            {!st ? <p class="sub" style="margin:10px 0 0">{id === me ? 'Le tue statistiche compaiono qui dopo il prossimo allenamento (se la condivisione è attiva).' : `${name} non condivide ancora le statistiche.`}</p> : <>
              <div class="stats">
                <div class="stat"><b>{st.total || 0}</b><span>Allenamenti</span></div>
                <div class="stat"><b>{(st.weeks || []).at(-1) || 0}</b><span>Questa sett.</span></div>
                <div class="stat"><b>{st.streak || 0} sett.</b><span>Di fila</span></div>
              </div>
              {st.weeks?.length > 0 && <WeekBars weeks={st.weeks} />}
            </>}
          </div>

          {st?.records?.length > 0 && <>
            <div class="sub" style="margin:16px 4px 6px;font-weight:600">Record</div>
            <div class="card" style="padding:4px 14px">
              {st.records.map(r => (
                <div class="list-item">
                  <span>🏆</span><div class="grow ellipsis">{r.name}</div>
                  <div style="text-align:right"><b>{fmt(r.kg)} kg × {r.reps}</b><div class="sub">1RM ~{fmt(r.e1rm, 0)} kg</div></div>
                </div>
              ))}
            </div>
          </>}

          <div class="sub" style="margin:16px 4px 6px;font-weight:600">Schede</div>
          {d.templates.length === 0 ? <div class="sub" style="padding:4px">Nessuna scheda condivisa</div> : <div class="stack">
            {d.templates.map(t => (
              <div class="card row">
                <div class="grow"><b class="ellipsis" style="display:block">{t.name}</b><div class="sub ellipsis">{(t.items || []).map(i => i.name).join(' · ')}</div></div>
                {id !== me && <button class="btn soft sm" onClick={() => setCopy(t)}>Copia</button>}
              </div>
            ))}
          </div>}

          <div class="sub" style="margin:16px 4px 6px;font-weight:600">Post</div>
          {d.posts.length === 0 ? <div class="sub" style="padding:4px">Nessun post</div> : <div class="stack">
            {d.posts.map(p => <PostCard key={p.id} p={p} me={me} onLike={() => reactTo(p, p.likeIds.includes(me) ? null : '❤️')} onReact={e => reactTo(p, e)} onOpen={() => onOpenPost(p.id)} />)}
          </div>}
        </>}
      </div>
      {copy && <Confirm title={`Copiare "${copy.name}"?`} text="Viene aggiunta alle tue schede con serie, ripetizioni e recuperi; poi puoi modificarla." ok="Copia"
        onClose={() => setCopy(null)} onOk={() => { copyTemplate(copy, name); toast('Scheda aggiunta alle tue') }} />}
    </Sheet>
  )
}

/** Aggiunge la scheda alle proprie (crea gli esercizi che mancano) */
function copyTemplate(t, owner) {
  update(s => {
    ;(t.items || []).forEach(i => {
      const known = findExercise(i.name, s.custom)
      if (!known.p) s.custom = [...(s.custom || []), { n: i.name, p: i.primary || 'Petto medio', s: (i.secondary || '').split(',').map(x => x.trim()).filter(Boolean), t: i.type === 'CARDIO' ? 'C' : i.type === 'BODYWEIGHT' ? 'B' : 'S' }]
    })
    s.templates.push({
      id: uid(), name: `${t.name} (di ${owner})`.slice(0, 80),
      items: (t.items || []).map(i => ({ name: i.name, sets: i.sets || 3, reps: i.reps || 8, repsMax: i.repsMax || null, rest: i.rest || s.settings.rest || 90 }))
    })
  })
}

function WeekBars({ weeks }) {
  const max = Math.max(1, ...weeks)
  const mon = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d })()
  return (
    <div style="margin-top:14px">
      <div class="sub small">Allenamenti a settimana</div>
      <div style="display:flex;gap:6px;align-items:flex-end;height:84px;margin-top:6px">
        {weeks.map((n, i) => {
          const d = new Date(mon); d.setDate(d.getDate() - (weeks.length - 1 - i) * 7)
          return <div style="flex:1;text-align:center">
            <div class="small">{n}</div>
            <div style={`height:${Math.max(3, 46 * n / max)}px;border-radius:5px;background:var(--accent);opacity:${i === weeks.length - 1 ? 1 : .45}`} />
            <div class="sub" style="font-size:10px">{d.getDate()}/{d.getMonth() + 1}</div>
          </div>
        })}
      </div>
    </div>
  )
}

// =====================================================================
// Sfide
// =====================================================================

const fmtProgress = (c, v) => c.metric === 'volume' ? (v >= 10000 ? `${fmt(v / 1000)} t` : `${fmtInt(v)} kg`) : c.metric === 'minutes' ? `${fmtInt(v)} min` : fmtInt(v)

export function ChallengesTab({ me, onProfile }) {
  const [list, setList] = useState(null)
  const [err, setErr] = useState(null)
  const [creating, setCreating] = useState(false)
  const load = async () => { setErr(null); try { setList(await api.challenges()) } catch (e) { setErr(errorText(e)) } }
  useEffect(() => { load() }, [])
  const today = dayKey()
  const invited = (list || []).filter(c => c.members.some(m => m.user_id === me && m.status === 'invited'))
  const active = (list || []).filter(c => !invited.includes(c) && c.ends_on >= today)
  const past = (list || []).filter(c => !invited.includes(c) && c.ends_on < today)
  const act = async fn => { try { await fn(); await load() } catch (e) { toast(errorText(e)) } }

  return (
    <>
      <button class="btn block" style="margin-bottom:12px" onClick={() => setCreating(true)}><Icon name="plus" size={18} /> Nuova sfida</button>
      {err ? <Empty icon="info" title="Impossibile caricare" text={err}><button class="btn sm" onClick={load}>Riprova</button></Empty>
        : list == null ? <Spinner /> : list.length === 0 ? <Empty icon="trophy" title="Nessuna sfida" text="Sfida i tuoi amici: chi fa più allenamenti, più volume o più serie in un periodo." />
          : <div class="stack">
            {invited.length > 0 && <div class="sub" style="font-weight:600;margin:4px">Inviti</div>}
            {invited.map(c => <ChallengeCard c={c} me={me} act={act} onProfile={onProfile} />)}
            {active.length > 0 && <div class="sub" style="font-weight:600;margin:4px">In corso</div>}
            {active.map(c => <ChallengeCard c={c} me={me} act={act} onProfile={onProfile} />)}
            {past.length > 0 && <div class="sub" style="font-weight:600;margin:4px">Concluse</div>}
            {past.map(c => <ChallengeCard c={c} me={me} act={act} onProfile={onProfile} />)}
          </div>}
      {creating && <CreateChallenge me={me} onClose={() => setCreating(false)} onDone={() => { setCreating(false); load(); toast('Sfida creata') }} />}
    </>
  )
}

function ChallengeCard({ c, me, act, onProfile }) {
  const [confirm, setConfirm] = useState(null)
  const today = dayKey()
  const ended = c.ends_on < today, started = c.starts_on <= today
  const joined = c.members.filter(m => m.status === 'joined')
  const pending = c.members.filter(m => m.status === 'invited')
  const mine = c.members.find(m => m.user_id === me)
  const scale = Math.max(Number(c.goal) || 0, ...joined.map(m => m.progress), 1)
  const left = Math.round((keyDate(c.ends_on) - keyDate(today)) / 86400000)
  return (
    <div class="card">
      <div class="row"><span style="font-size:22px">🔥</span><div class="grow">
        <h2>{c.title}</h2>
        <div class="sub">{api.METRICS[c.metric]}{c.goal ? ` · obiettivo ${fmtProgress(c, Number(c.goal))}` : ''} · {ended ? `conclusa il ${keyLabel(c.ends_on, { day: 'numeric', month: 'short' })}` : !started ? `inizia il ${keyLabel(c.starts_on, { day: 'numeric', month: 'short' })}` : left === 0 ? 'ultimo giorno' : `ancora ${left} giorni`}</div>
      </div></div>
      <div style="margin-top:10px">
        {joined.map((m, i) => (
          <div style="padding:5px 0;cursor:pointer" onClick={() => onProfile?.(m.user_id)}>
            <div class="row" style="gap:8px">
              <span style="width:24px">{started ? (['🥇', '🥈', '🥉'][i] || `${i + 1}.`) : '•'}</span>
              <span class="grow ellipsis" style={m.user_id === me ? 'font-weight:600' : ''}>{m.user_id === me ? 'Tu' : nameOf(m.profile)}</span>
              <b>{fmtProgress(c, m.progress)}</b>
            </div>
            <div class="progress" style="margin:4px 0 0 32px"><div style={`width:${Math.min(100, m.progress / scale * 100)}%;${c.goal && m.progress >= c.goal ? 'background:var(--green)' : ''}`} /></div>
          </div>
        ))}
      </div>
      {pending.length > 0 && <div class="sub small" style="margin-top:6px">In attesa: {pending.map(m => nameOf(m.profile)).join(', ')}</div>}
      <div class="row" style="margin-top:10px">
        {mine?.status === 'invited' ? <>
          <button class="btn sm" onClick={() => act(() => api.joinChallenge(me, c.id))}>Partecipa</button>
          <button class="btn ghost sm" onClick={() => act(() => api.leaveChallenge(me, c.id))}>Rifiuta</button>
        </> : c.creator === me ? <button class="btn danger sm" onClick={() => setConfirm('delete')}>Elimina sfida</button>
          : mine ? <button class="btn ghost sm" onClick={() => setConfirm('leave')}>Esci dalla sfida</button> : null}
      </div>
      {confirm && <Confirm title={confirm === 'delete' ? 'Eliminare la sfida?' : 'Uscire dalla sfida?'} text={confirm === 'delete' ? 'Sparisce per tutti i partecipanti.' : 'Non comparirai più nella classifica.'}
        ok={confirm === 'delete' ? 'Elimina' : 'Esci'} danger onClose={() => setConfirm(null)}
        onOk={() => act(() => confirm === 'delete' ? api.deleteChallenge(c.id) : api.leaveChallenge(me, c.id))} />}
    </div>
  )
}

function CreateChallenge({ me, onClose, onDone }) {
  const [friends, setFriends] = useState([])
  const [title, setTitle] = useState('')
  const [metric, setMetric] = useState('workouts')
  const [period, setPeriod] = useState(1)
  const [goal, setGoal] = useState('')
  const [invite, setInvite] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  useEffect(() => { api.friendships(me).then(r => setFriends(r.filter(f => f.status === 'accepted' && f.other).map(f => f.other))).catch(() => { }) }, [])
  const t = dayKey(), d = keyDate(t)
  const sunday = addDays(t, (7 - d.getDay()) % 7)
  const endOfMonth = dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0))
  const nextStart = dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 1)), nextEnd = dayKey(new Date(d.getFullYear(), d.getMonth() + 2, 0))
  const periods = [['Questa settimana', t, sunday], ['7 giorni', t, addDays(t, 6)], ['14 giorni', t, addDays(t, 13)], ['30 giorni', t, addDays(t, 29)], ['Questo mese', t, endOfMonth], ['Mese prossimo', nextStart, nextEnd]]
  const [, start, end] = periods[period]
  const go = async () => {
    setBusy(true); setErr(null)
    try {
      await api.createChallenge(me, { title, metric, goal: parseFloat(goal.replace(',', '.')) || null, start, end, invite })
      onDone()
    } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }
  return (
    <Sheet onClose={onClose} title="Nuova sfida">
      <input class="field" placeholder="Nome (es. Gennaio di fuoco)" value={title} maxLength={60} onInput={e => setTitle(e.target.value)} />
      <label class="lbl">Chi vince</label>
      <div class="chips" style="flex-wrap:wrap">{Object.entries(api.METRICS).map(([k, l]) => <button class={'chip' + (metric === k ? ' on' : '')} onClick={() => setMetric(k)}>{l}</button>)}</div>
      <label class="lbl">Durata</label>
      <div class="chips" style="flex-wrap:wrap">{periods.map(([l], i) => <button class={'chip' + (period === i ? ' on' : '')} onClick={() => setPeriod(i)}>{l}</button>)}</div>
      <div class="sub small" style="margin-top:6px">Dal {keyLabel(start, { day: 'numeric', month: 'short' })} al {keyLabel(end, { day: 'numeric', month: 'short' })}</div>
      <label class="lbl">Obiettivo (facoltativo)</label>
      <input class="field" inputMode="decimal" value={goal} onInput={e => setGoal(e.target.value)}
        placeholder={{ workouts: 'es. 12 allenamenti', volume: 'es. 100000 kg', sets: 'es. 200 serie', minutes: 'es. 600 minuti' }[metric]} />
      <label class="lbl">Invita</label>
      {friends.length === 0 ? <div class="sub">Aggiungi prima qualche amico.</div> : <div class="card" style="padding:2px 14px">
        {friends.map(f => (
          <button class="list-item" style="width:100%;text-align:left" onClick={() => setInvite(invite.includes(f.id) ? invite.filter(x => x !== f.id) : [...invite, f.id])}>
            <Avatar profile={f} sm /><div class="grow">{nameOf(f)}</div>
            <div class={'check' + (invite.includes(f.id) ? ' on' : '')} style="width:28px;height:28px;margin:0"><Icon name="check" size={15} /></div>
          </button>
        ))}
      </div>}
      {err && <div class="error">{err}</div>}
      <button class="btn block" style="margin-top:14px" disabled={busy || !title.trim() || !invite.length} onClick={go}>{busy ? 'Creo…' : 'Crea sfida'}</button>
      <p class="sub small">Contano gli allenamenti di chi ha attiva la condivisione delle statistiche (Profilo).</p>
    </Sheet>
  )
}
