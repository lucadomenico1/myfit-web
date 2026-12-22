import { render } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import './styles.css'
import { sb, errorText } from './supabase.js'
import { syncOnLogin, onLogout, useAppState, update, restText, getState, replaceAll, saveFile, dayKey, doneSets } from './store.js'
import { myProfile, createProfile, updateDisplayName, nameOf, friendships } from './social.js'
import { Icon } from './icons.jsx'
import { Sheet, Spinner, ToastHost, Avatar, Confirm, toast } from './ui.jsx'
import { WorkoutTab, ActiveWorkout } from './workout.jsx'
import { FeedTab, ActivityTab, PostDetail } from './socialScreens.jsx'
import { DietTab } from './diet.jsx'
import { FriendProfile } from './friends.jsx'
import { syncShared } from './social.js'
import { findExercise } from './muscles.js'
import { ProgressTab } from './stats.jsx'
import { MEALS } from './food.js'
import { MEASURES } from './body.jsx'
import { pushSupported, pushEnabled, enablePush, disablePush, isIos, isStandalone } from './push.js'

function App() {
  const [session, setSession] = useState(undefined)
  const [profile, setProfile] = useState(undefined)

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) { setProfile(session === null ? null : undefined); return }
    let on = true
    syncOnLogin(session.user.id)
    myProfile(session.user.id).then(p => on && setProfile(p)).catch(() => on && setProfile(null))
    return () => { on = false }
  }, [session?.user?.id])

  if (session === undefined || (session && profile === undefined)) return <div style="padding-top:40vh"><Spinner /></div>
  if (!session) return <Auth />
  if (!profile) return <ProfileSetup uid={session.user.id} onDone={setProfile} />
  return <Main me={session.user.id} profile={profile} setProfile={setProfile} email={session.user.email} />
}

// ---------------------------------------------------------------------
// Accesso
// ---------------------------------------------------------------------

function Auth() {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [info, setInfo] = useState(null)

  const go = async e => {
    e.preventDefault()
    setBusy(true); setErr(null); setInfo(null)
    try {
      if (mode === 'login') {
        const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: pw })
        if (error) throw error
      } else if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({ email: email.trim(), password: pw })
        if (error) throw error
        if (!data.session) setInfo('Ti abbiamo mandato una mail: apri il link per confermare, poi accedi.')
      } else {
        const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.href.split('#')[0] })
        if (error) throw error
        setInfo('Se l\'email è registrata, riceverai un link per cambiare la password.')
      }
    } catch (e2) {
      setErr(/Email not confirmed/i.test(e2?.message || '') ? 'Devi prima confermare l\'email dal link che ti abbiamo mandato.' : errorText(e2))
    } finally { setBusy(false) }
  }

  return (
    <div class="page" style="padding-top:calc(env(safe-area-inset-top) + 9vh);max-width:420px">
      <img src="icon-192.png" class="logo" alt="" />
      <h1 class="center">MyFit</h1>
      <p class="center muted" style="margin:6px 0 26px">Allenati insieme ai tuoi amici</p>
      <form onSubmit={go}>
        <input class="field" type="email" autocomplete="email" placeholder="Email" value={email} onInput={e => setEmail(e.target.value)} required />
        {mode !== 'reset' && <input class="field" style="margin-top:10px" type="password" autocomplete={mode === 'login' ? 'current-password' : 'new-password'}
          placeholder="Password (min. 6 caratteri)" value={pw} onInput={e => setPw(e.target.value)} required minLength={6} />}
        {err && <div class="error">{err}</div>}
        {info && <div class="banner" style="margin:12px 0 0">{info}</div>}
        <button class="btn block" style="margin-top:16px" disabled={busy}>
          {busy ? 'Attendi…' : mode === 'login' ? 'Accedi' : mode === 'signup' ? 'Crea account' : 'Invia link'}
        </button>
      </form>
      <div class="center" style="margin-top:18px">
        {mode === 'login' ? <>
          <button class="muted" onClick={() => { setMode('signup'); setErr(null); setInfo(null) }}>Non hai un account? <b style="color:var(--accent)">Registrati</b></button>
          <div style="margin-top:12px"><button class="muted small" onClick={() => { setMode('reset'); setErr(null); setInfo(null) }}>Password dimenticata?</button></div>
        </> : <button class="muted" onClick={() => { setMode('login'); setErr(null); setInfo(null) }}>Hai già un account? <b style="color:var(--accent)">Accedi</b></button>}
      </div>
      <p class="center sub" style="margin-top:28px">Se hai già MyFit su Android, usa lo stesso account.</p>
    </div>
  )
}

function ProfileSetup({ uid, onDone }) {
  const [username, setUsername] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const valid = /^[a-z0-9_.]{3,20}$/.test(username.trim().toLowerCase())
  const go = async e => {
    e.preventDefault()
    if (!valid) return setErr('Nome utente: 3–20 caratteri, solo lettere, numeri, _ e .')
    setBusy(true); setErr(null)
    try { onDone(await createProfile(uid, username, name || username)) } catch (e2) { setErr(errorText(e2)) } finally { setBusy(false) }
  }
  return (
    <div class="page" style="padding-top:calc(env(safe-area-inset-top) + 10vh);max-width:420px">
      <h1>Crea il profilo</h1>
      <p class="muted">Gli amici ti trovano con il nome utente.</p>
      <form onSubmit={go}>
        <label class="lbl">Nome utente</label>
        <input class="field" autocapitalize="off" placeholder="es. luca_d" value={username} onInput={e => setUsername(e.target.value.toLowerCase())} />
        <label class="lbl">Nome visualizzato</label>
        <input class="field" placeholder="es. Luca" value={name} onInput={e => setName(e.target.value)} />
        {err && <div class="error">{err}</div>}
        <button class="btn block" style="margin-top:18px" disabled={busy}>{busy ? 'Attendi…' : 'Continua'}</button>
      </form>
      <button class="btn danger block" style="margin-top:8px" onClick={() => sb.auth.signOut()}>Esci</button>
    </div>
  )
}

// ---------------------------------------------------------------------
// App con le schede in basso
// ---------------------------------------------------------------------

function Main({ me, profile, setProfile, email }) {
  const s = useAppState()
  const [tab, setTab] = useState(() => sessionStorage.getItem('tab') || 'workout')
  const [workoutOpen, setWorkoutOpen] = useState(true)
  const [post, setPost] = useState(null) // { id, refresh }
  const [profileId, setProfileId] = useState(null)
  // Statistiche e schede per gli amici: si aggiornano qualche secondo dopo ogni modifica
  useEffect(() => {
    const t = setTimeout(() => { syncShared(me, s, n => findExercise(n, s.custom)).catch(() => { }) }, 4000)
    return () => clearTimeout(t)
  }, [me, s.workouts, s.templates, s.settings.shareStats])
  const [requests, setRequests] = useState(0)
  // Conta le richieste di amicizia in arrivo (per il pallino rosso)
  useEffect(() => {
    let on = true
    const check = () => friendships(me).then(r => on && setRequests(r.filter(f => f.status !== 'accepted' && f.addressee === me).length)).catch(() => { })
    check()
    const vis = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', vis)
    return () => { on = false; document.removeEventListener('visibilitychange', vis) }
  }, [me])
  useEffect(() => { sessionStorage.setItem('tab', tab) }, [tab])
  useEffect(() => { if (s.active) setWorkoutOpen(true) }, [s.active?.id])

  const openPost = (id, refresh) => setPost({ id, refresh })
  const tabs = [['workout', 'dumbbell', 'Allenamento'], ['diet', 'apple', 'Dieta'], ['progress', 'chart', 'Progressi'], ['feed', 'users', 'Amici'], ['profile', 'user', 'Profilo']]
  const [activity, setActivity] = useState(false)

  return (
    <div class="app">
      {tab === 'workout' && <WorkoutTab me={me} />}
      {tab === 'diet' && <DietTab />}
      {tab === 'progress' && <ProgressTab me={me} />}
      {tab === 'feed' && <FeedTab me={me} onOpenPost={openPost} requests={requests} onActivity={() => setActivity(true)} onProfile={id => id && setProfileId(id)} />}
      {activity && <Sheet full onClose={() => setActivity(false)}><div style="overflow-y:auto;flex:1;margin:-14px -18px 0"><ActivityTab me={me} onOpenPost={openPost} onCount={setRequests} onClose={() => setActivity(false)} /></div></Sheet>}
      {tab === 'profile' && <ProfileTab me={me} profile={profile} setProfile={setProfile} email={email} />}

      {s.active && !workoutOpen && (
        <button onClick={() => setWorkoutOpen(true)} style="position:fixed;left:12px;right:12px;bottom:calc(70px + env(safe-area-inset-bottom));z-index:22;background:var(--accent);color:#fff;border-radius:14px;padding:12px 16px;display:flex;align-items:center;gap:10px;font-weight:600;box-shadow:0 6px 18px rgba(37,99,235,.3)">
          <Icon name="dumbbell" size={20} /> <span class="grow ellipsis" style="text-align:left">{s.active.name} in corso</span> <Icon name="up" size={18} />
        </button>
      )}

      <nav class="tabbar">
        {tabs.map(([k, ic, label]) => (
          <button class={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            <Icon name={ic} size={24} stroke={tab === k ? 2.2 : 1.8} />{label}
            {k === 'feed' && requests > 0 && <span class="badge">{requests}</span>}
          </button>
        ))}
      </nav>

      {/* Resta montato anche quando è ridotto, così il timer di recupero continua */}
      <div style={workoutOpen ? '' : 'display:none'}><ActiveWorkout me={me} profile={profile} onMinimize={() => setWorkoutOpen(false)} /></div>
      {profileId && <FriendProfile id={profileId} me={me} onClose={() => setProfileId(null)} onOpenPost={id => openPost(id)} />}
      {post && <PostDetail id={post.id} me={me} onClose={() => setPost(null)} onChanged={post.refresh} />}
      <ToastHost />
    </div>
  )
}

function ProfileTab({ me, profile, setProfile, email }) {
  const s = useAppState()
  const [editName, setEditName] = useState(false)
  const [name, setName] = useState(profile.display_name || '')
  const [logout, setLogout] = useState(false)
  const [install, setInstall] = useState(false)
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone
  const done = s.workouts.filter(w => w.end)

  return (
    <div class="page">
      <div class="head"><h1>Profilo</h1></div>
      <div class="card">
        <div class="row">
          <Avatar profile={profile} />
          <div class="grow"><div style="font-weight:600;font-size:17px" class="ellipsis">{nameOf(profile)}</div><div class="sub">@{profile.username}</div></div>
          <button class="icon-btn" onClick={() => setEditName(true)} aria-label="Modifica nome"><Icon name="edit" size={19} /></button>
        </div>
        <div class="stats">
          <div class="stat"><b>{done.length}</b><span>Allenamenti</span></div>
          <div class="stat"><b>{s.templates.length}</b><span>Schede</span></div>
        </div>
      </div>

      {!standalone && (
        <button class="card row" style="width:100%;text-align:left;margin-top:12px" onClick={() => setInstall(true)}>
          <Icon name="share" size={22} style="color:var(--accent)" />
          <div class="grow"><b>Aggiungi alla schermata Home</b><div class="sub">Si apre a tutto schermo come un'app</div></div>
          <Icon name="chevron" size={18} style="color:var(--sub)" />
        </button>
      )}

      <div class="sub" style="margin:18px 4px 6px;font-weight:600">Allenamento</div>
      <div class="card" style="padding:4px 14px">
        <div class="list-item" style="flex-wrap:wrap">
          <div class="grow">Recupero predefinito</div><b>{restText(s.settings.rest || 90)}</b>
          <div class="chips" style="width:100%;margin-top:8px">{[60, 90, 120, 180].map(r => <button class={'chip' + ((s.settings.rest || 90) === r ? ' on' : '')} onClick={() => update(st => { st.settings.rest = r })}>{restText(r)}</button>)}</div>
        </div>
        <PushToggle />
        <button class="list-item" style="width:100%;text-align:left" onClick={() => update(st => { st.settings.sound = st.settings.sound === false })}>
          <div class="grow">Bip a fine recupero<div class="sub">Con l'app aperta</div></div>
          <div style={`width:50px;height:30px;border-radius:15px;padding:3px;background:${s.settings.sound !== false ? 'var(--green)' : 'var(--soft)'};transition:.2s`}>
            <div style={`width:24px;height:24px;border-radius:12px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2);transition:.2s;transform:translateX(${s.settings.sound !== false ? 20 : 0}px)`} />
          </div>
        </button>
      </div>

      <DataSection />

      <div class="sub" style="margin:18px 4px 6px;font-weight:600">Amici</div>
      <div class="card" style="padding:4px 14px">
        <button class="list-item" style="width:100%;text-align:left" onClick={() => update(st => { st.settings.shareStats = st.settings.shareStats === false })}>
          <div class="grow">Condividi statistiche e schede<div class="sub">Gli amici vedono quanti allenamenti fai, i record e le schede (per copiarle). Serve per le sfide. Dieta e peso restano privati.</div></div>
          <Switch on={s.settings.shareStats !== false} />
        </button>
      </div>

      <div class="sub" style="margin:18px 4px 6px;font-weight:600">Account</div>
      <div class="card" style="padding:4px 14px">
        <div class="list-item"><div class="grow">Email</div><span class="sub ellipsis" style="max-width:60%">{email}</span></div>
        <div class="list-item"><div class="grow">Salvataggio</div><span class="sub">Schede e storico salvati nel cloud</span></div>
        <button class="list-item" style="width:100%;color:var(--red)" onClick={() => setLogout(true)}><Icon name="logout" size={20} /> Esci</button>
      </div>
      <p class="sub center" style="margin-top:20px">MyFit web · versione 2.0</p>

      {editName && (
        <Sheet onClose={() => setEditName(false)} title="Nome visualizzato">
          <input class="field" value={name} onInput={e => setName(e.target.value)} />
          <button class="btn block" style="margin-top:12px" onClick={async () => {
            try { await updateDisplayName(me, name); setProfile({ ...profile, display_name: name.trim() }); setEditName(false) } catch (e) { toast(errorText(e)) }
          }}>Salva</button>
        </Sheet>
      )}
      {install && (
        <Sheet onClose={() => setInstall(false)} title="Aggiungi alla Home">
          <ol style="padding-left:20px;margin:0;line-height:1.7">
            <li>Apri questa pagina con <b>Safari</b> (su iPhone)</li>
            <li>Tocca il pulsante <b>Condividi</b> <Icon name="share" size={16} /> in basso</li>
            <li>Scorri e scegli <b>Aggiungi alla schermata Home</b></li>
            <li>Tocca <b>Aggiungi</b>: trovi l'icona MyFit tra le app</li>
          </ol>
          <p class="sub">Su Android: menu ⋮ di Chrome → <b>Installa app</b>.</p>
          <button class="btn block" style="margin-top:8px" onClick={() => setInstall(false)}>Ho capito</button>
        </Sheet>
      )}
      {logout && <Confirm title="Uscire dall'account?" text="Schede e storico restano salvati nel cloud e tornano quando accedi di nuovo." ok="Esci"
        onOk={async () => { await sb.auth.signOut(); onLogout() }} onClose={() => setLogout(false)} />}
    </div>
  )
}

function Switch({ on }) {
  return <div style={`flex:none;width:50px;height:30px;border-radius:15px;padding:3px;background:${on ? 'var(--green)' : 'var(--soft)'};transition:.2s`}>
    <div style={`width:24px;height:24px;border-radius:12px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2);transition:.2s;transform:translateX(${on ? 20 : 0}px)`} /></div>
}

function PushToggle() {
  const [on, setOn] = useState(pushEnabled())
  const [busy, setBusy] = useState(false)
  const needsHome = isIos() && !isStandalone()
  const toggle = async () => {
    if (busy) return
    setBusy(true)
    try {
      if (on) { await disablePush(); setOn(false) }
      else { await enablePush(); setOn(true); toast('Notifiche attive: ora il timer suona anche a schermo bloccato') }
    } catch (e) { toast(errorText(e)) } finally { setBusy(false) }
  }
  return (
    <button class="list-item" style="width:100%;text-align:left" onClick={toggle}>
      <div class="grow">Notifica a fine recupero
        <div class="sub">{needsHome ? 'Prima aggiungi MyFit alla schermata Home' : !pushSupported() ? 'Non supportata da questo browser' : 'Suona anche a schermo bloccato e con la musica'}</div></div>
      {busy ? <span class="sub">…</span> : <Switch on={on} />}
    </button>
  )
}

// ---------------------------------------------------------------------
// I tuoi dati: esportazione CSV, backup e ripristino
// ---------------------------------------------------------------------

const csvCell = v => { const x = v == null ? '' : String(v); return /[;"\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x }
const csv = rows => '\uFEFF' + rows.map(r => r.map(csvCell).join(';')).join('\r\n')
const n = v => v == null || v === '' ? '' : String(Math.round(v * 100) / 100).replace('.', ',')

function DataSection() {
  const [restore, setRestore] = useState(null)
  const [csvOpen, setCsvOpen] = useState(false)
  const s = getState()
  const exportCsv = async kind => {
    const st = getState()
    if (kind === 'allenamenti') {
      const rows = [['Data', 'Ora', 'Allenamento', 'Durata (min)', 'Esercizio', 'Serie', 'Tipo', 'Kg', 'Ripetizioni', 'RPE']]
      st.workouts.filter(w => w.end).sort((a, b) => a.start - b.start).forEach(w => w.exercises.forEach(e => e.sets.forEach((x, i) => {
        const d = new Date(w.start)
        rows.push([dayKey(d), d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }), w.name, Math.round((w.end - w.start) / 60000), e.name, i + 1,
          { W: 'Riscaldamento', D: 'Drop', F: 'Cedimento' }[x.type] || 'Normale', n(x.kg), n(x.reps), n(x.rpe)])
      })))
      await saveFile(`myfit-allenamenti-${dayKey()}.csv`, csv(rows), 'text/csv')
    } else if (kind === 'diario') {
      const rows = [['Data', 'Pasto', 'Alimento', 'Grammi', 'Kcal', 'Proteine', 'Carboidrati', 'Grassi', 'Fibre', 'Zuccheri', 'Saturi', 'Sodio (mg)']]
      Object.keys(st.diet.days).sort().forEach(day => {
        const d = st.diet.days[day]
        MEALS.forEach(m => d.entries.filter(e => e.meal === m).forEach(e => rows.push([day, m, e.name, n(e.grams), n(e.k), n(e.p), n(e.c), n(e.f), n(e.fi), n(e.su), n(e.sa), n(e.na)])))
        if (d.water) rows.push([day, 'Acqua', 'Acqua (ml)', d.water, '', '', '', '', '', '', '', ''])
      })
      await saveFile(`myfit-diario-${dayKey()}.csv`, csv(rows), 'text/csv')
    } else {
      const rows = [['Data', ...MEASURES.map(m => `${m[1]} (${m[2]})`)]]
      Object.keys(st.body.metrics).sort().forEach(day => rows.push([day, ...MEASURES.map(m => n(st.body.metrics[day][m[0]]))]))
      await saveFile(`myfit-misure-${dayKey()}.csv`, csv(rows), 'text/csv')
    }
  }
  const pick = e => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    f.text().then(t => { const j = JSON.parse(t); if (!j || !Array.isArray(j.workouts)) throw 0; setRestore(j) }).catch(() => toast('File non valido: serve un backup di MyFit web'))
  }
  return (
    <>
      <div class="sub" style="margin:18px 4px 6px;font-weight:600">I tuoi dati</div>
      <div class="card" style="padding:4px 14px">
        <button class="list-item" style="width:100%;text-align:left" onClick={() => setCsvOpen(true)}>
          <Icon name="share" size={20} /><div class="grow">Esporta in CSV<div class="sub">Per Excel o Fogli Google</div></div></button>
        <button class="list-item" style="width:100%;text-align:left" onClick={() => saveFile(`myfit-backup-${dayKey()}.json`, JSON.stringify({ ...getState(), active: null }), 'application/json')}>
          <Icon name="history" size={20} /><div class="grow">Salva un backup<div class="sub">Un file con tutti i dati, da tenere dove vuoi</div></div></button>
        <label class="list-item" style="width:100%">
          <Icon name="refresh" size={20} /><div class="grow">Ripristina da backup<div class="sub">Sostituisce i dati attuali</div></div>
          <input type="file" accept="application/json,.json" style="display:none" onChange={pick} /></label>
      </div>
      {csvOpen && (
        <Sheet onClose={() => setCsvOpen(false)} title="Esporta in CSV">
          <button class="list-item" style="width:100%" onClick={() => exportCsv('allenamenti')}><Icon name="dumbbell" size={20} /> Allenamenti ({s.workouts.filter(w => w.end).length})</button>
          <button class="list-item" style="width:100%" onClick={() => exportCsv('diario')}><Icon name="apple" size={20} /> Diario alimentare ({Object.keys(s.diet.days).length} giorni)</button>
          <button class="list-item" style="width:100%" onClick={() => exportCsv('misure')}><Icon name="chart" size={20} /> Peso e misure ({Object.keys(s.body.metrics).length})</button>
        </Sheet>
      )}
      {restore && <Confirm title="Ripristinare il backup?" text={`${restore.workouts.filter(w => w.end).length} allenamenti, ${(restore.templates || []).length} schede, ${Object.keys(restore.diet?.days || {}).length} giorni di diario. I dati attuali verranno sostituiti.`}
        ok="Ripristina" danger onOk={() => { replaceAll({ ...restore, active: null }); toast('Backup ripristinato') }} onClose={() => setRestore(null)} />}
    </>
  )
}

render(<App />, document.getElementById('app'))

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }))
}
