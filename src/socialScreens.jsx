import { useEffect, useState, useCallback } from 'preact/hooks'
import { Icon } from './icons.jsx'
import { Sheet, Confirm, Avatar, Empty, Spinner, toast } from './ui.jsx'
import * as api from './social.js'
import { nameOf } from './social.js'
import { errorText } from './supabase.js'
import { fmtInt, timeAgo } from './store.js'
import { ChallengesTab } from './friends.jsx'

// =====================================================================
// Feed + classifica
// =====================================================================

export function FeedTab({ me, onOpenPost, requests = 0, onActivity, onProfile }) {
  const [posts, setPosts] = useState(null)
  const [err, setErr] = useState(null)
  const [seg, setSeg] = useState('feed')
  const [writing, setWriting] = useState(false)

  const load = useCallback(async () => {
    setErr(null)
    try { setPosts(await api.feed()) } catch (e) { setErr(errorText(e)) }
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    const vis = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', vis)
    return () => document.removeEventListener('visibilitychange', vis)
  }, [load])

  const reactTo = async (p, emoji) => {
    const before = p.reactions || {}
    const target = !emoji || before[me] === emoji ? null : emoji
    const next = { ...before }; if (target) next[me] = target; else delete next[me]
    const apply = r => setPosts(ps => ps.map(x => x.id === p.id ? { ...x, reactions: r, likeIds: Object.keys(r) } : x))
    apply(next)
    try { target ? await api.react(me, p.id, target) : await api.unlike(me, p.id) } catch (e) { apply(before); toast(errorText(e)) }
  }
  const toggleLike = p => reactTo(p, p.likeIds.includes(me) ? null : '❤️')

  return (
    <div class="page">
      <div class="head">
        <h1>Amici</h1>
        <div class="row" style="gap:2px">
          <button class="icon-btn" onClick={load} aria-label="Aggiorna"><Icon name="refresh" size={20} /></button>
          <button class="icon-btn" onClick={onActivity} aria-label="Novità"><Icon name="bell" size={21} />{requests > 0 && <span class="badge" style="top:2px;right:2px">{requests}</span>}</button>
        </div>
      </div>
      <div class="seg">
        <button class={seg === 'feed' ? 'on' : ''} onClick={() => setSeg('feed')}>Feed</button>
        <button class={seg === 'classifica' ? 'on' : ''} onClick={() => setSeg('classifica')}>Classifica</button>
        <button class={seg === 'sfide' ? 'on' : ''} onClick={() => setSeg('sfide')}>Sfide</button>
        <button class={seg === 'amici' ? 'on' : ''} onClick={() => setSeg('amici')}>Persone</button>
      </div>

      {seg === 'amici' ? <FriendsList me={me} onChanged={load} onProfile={onProfile} /> : seg === 'sfide' ? <ChallengesTab me={me} onProfile={onProfile} /> : err ? (
        <Empty icon="info" title="Impossibile caricare" text={err}><button class="btn sm" onClick={load}>Riprova</button></Empty>
      ) : posts == null ? <Spinner /> : seg === 'feed' ? (
        posts.length === 0 ? <Empty icon="users" title="Il feed è vuoto" text="Aggiungi un amico da 'Persone' o condividi il tuo primo allenamento." /> :
          <div class="stack">{posts.map(p => <PostCard key={p.id} p={p} me={me} onLike={() => toggleLike(p)} onReact={e => reactTo(p, e)} onProfile={onProfile} onOpen={() => onOpenPost(p.id, load)} />)}</div>
      ) : <Leaderboard posts={posts} me={me} onProfile={onProfile} />}

      {seg === 'feed' && <button class="fab" onClick={() => setWriting(true)}><Icon name="edit" size={18} /> Scrivi</button>}
      {writing && <WritePost me={me} onClose={() => setWriting(false)} onDone={() => { setWriting(false); load() }} />}
    </div>
  )
}

function Photo({ path }) {
  const [url, setUrl] = useState(null)
  useEffect(() => { let on = true; api.photoUrl(path).then(u => on && setUrl(u)); return () => { on = false } }, [path])
  return url ? <img src={url} class="post-photo" loading="lazy" /> : <div class="post-photo" style="height:220px" />
}

export function PostCard({ p, me, onLike, onOpen, full, onReact, onProfile }) {
  const d = p.data || {}
  const liked = p.likeIds.includes(me)
  const mine = (p.reactions || {})[me]
  const [picker, setPicker] = useState(false)
  const counts = api.reactionCounts(p)
  return (
    <div class="card">
      <div class="row" style={onProfile ? 'cursor:pointer' : ''} onClick={() => onProfile?.(p.user_id)}>
        <Avatar profile={p.author} />
        <div class="grow">
          <div style="font-weight:600" class="ellipsis">{nameOf(p.author)}</div>
          <div class="sub">{timeAgo(p.created_at)}</div>
        </div>
      </div>
      <div onClick={onOpen} style={onOpen ? 'cursor:pointer' : ''}>
        <h2 style="margin-top:12px">{p.title}</h2>
        {p.body && <p style="margin:6px 0 0;white-space:pre-wrap">{p.body}</p>}
        {p.kind === 'workout' && (
          <>
            <div class="stats">
              <div class="stat"><b>{d.duration_min ?? '–'} min</b><span>Durata</span></div>
              <div class="stat"><b>{fmtInt(d.volume)} kg</b><span>Volume</span></div>
              <div class="stat"><b>{d.sets ?? '–'}</b><span>Serie</span></div>
            </div>
            {Array.isArray(d.exercises) && d.exercises.length > 0 && (
              <div style="margin-top:10px">
                {(full ? d.exercises : d.exercises.slice(0, 4)).map(e => <div class="ex-line"><span class="ellipsis muted">{e.name}</span><span style="flex:none">{e.best}</span></div>)}
                {!full && d.exercises.length > 4 && <div class="sub">+ altri {d.exercises.length - 4}</div>}
              </div>
            )}
            {Array.isArray(d.prs) && d.prs.map(pr => <span class="pr">🏆 {pr}</span>)}
          </>
        )}
        {p.photo_path && <Photo path={p.photo_path} />}
      </div>
      <div class="actions" style="position:relative">
        <button class={liked ? 'liked' : ''} onClick={onLike}>
          {mine && mine !== '❤️' ? <span style="font-size:19px">{mine}</span> : <Icon name="heart" size={20} fill={liked ? 'currentColor' : 'none'} />}
          {counts.length > 1 || (counts[0] && counts[0][0] !== '❤️') ? <span>{counts.map(([e, n]) => `${e} ${n}`).join('  ')}</span> : (p.likeIds.length || '')}
        </button>
        {onReact && <button onClick={() => setPicker(!picker)} aria-label="Reagisci"><span style="font-size:17px;filter:grayscale(1);opacity:.7">😊</span>+</button>}
        {picker && <div style="position:absolute;bottom:34px;left:0;background:var(--card);border:1px solid var(--line);border-radius:999px;padding:4px;display:flex;gap:2px;box-shadow:0 6px 20px rgba(0,0,0,.15);z-index:5">
          {api.REACTIONS.map(e => <button style={`width:42px;height:42px;border-radius:21px;font-size:22px;justify-content:center;${mine === e ? 'background:var(--accent-soft)' : ''}`} onClick={() => { setPicker(false); onReact(e) }}>{e}</button>)}
        </div>}
        <button onClick={onOpen}><Icon name="chat" size={20} /> {p.commentCount || ''}</button>
      </div>
    </div>
  )
}

function Leaderboard({ posts, me, onProfile }) {
  const rows = api.leaderboard(posts)
  if (!rows.length) return <Empty icon="trophy" title="Nessun allenamento questa settimana" text="La classifica conta gli allenamenti condivisi negli ultimi 7 giorni." />
  return (
    <div class="card" style="padding:4px 14px">
      <div class="sub" style="padding:10px 0 4px">Ultimi 7 giorni · per volume</div>
      {rows.map((r, i) => (
        <div class="lead-row" style="cursor:pointer" onClick={() => onProfile?.(r.author.id)}>
          <div class={'rank' + (i === 0 ? ' gold' : i === 1 ? ' silver' : i === 2 ? ' bronze' : '')}>{i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</div>
          <Avatar profile={r.author} sm />
          <div class="grow"><div class="ellipsis" style="font-weight:500">{nameOf(r.author)}{r.author.id === me ? ' (tu)' : ''}</div><div class="sub">{r.workouts} allenament{r.workouts === 1 ? 'o' : 'i'}</div></div>
          <b>{fmtInt(r.volume)} kg</b>
        </div>
      ))}
    </div>
  )
}

function WritePost({ me, onClose, onDone }) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [photo, setPhoto] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const go = async () => {
    if (!title.trim() && !body.trim()) return
    setBusy(true); setErr(null)
    try {
      await api.publish(me, { kind: 'text', title: title.trim() || 'Aggiornamento', body: body.trim(), data: {}, photo: photo ? await api.compressImage(photo) : null })
      onDone(); toast('Pubblicato')
    } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }
  return (
    <Sheet onClose={onClose} title="Nuovo post">
      <input class="field" placeholder="Titolo" value={title} onInput={e => setTitle(e.target.value)} />
      <textarea class="field" style="margin-top:10px" placeholder="Scrivi qualcosa…" value={body} onInput={e => setBody(e.target.value)} />
      {photo && <img src={URL.createObjectURL(photo)} class="post-photo" />}
      <label class="btn ghost block" style="margin-top:10px"><Icon name="camera" size={18} /> {photo ? 'Cambia foto' : 'Aggiungi foto'}
        <input type="file" accept="image/*" style="display:none" onChange={e => e.target.files?.[0] && setPhoto(e.target.files[0])} /></label>
      {err && <div class="error">{err}</div>}
      <button class="btn block" style="margin-top:12px" disabled={busy} onClick={go}>{busy ? 'Pubblicazione…' : 'Pubblica'}</button>
    </Sheet>
  )
}

// =====================================================================
// Dettaglio post con commenti
// =====================================================================

export function PostDetail({ id, me, onClose, onChanged }) {
  const [post, setPost] = useState(undefined)
  const [list, setList] = useState([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [del, setDel] = useState(false)
  const load = async () => {
    try {
      const p = await api.getPost(id)
      setPost(p)
      if (p) setList(await api.comments(id))
    } catch (e) { toast(errorText(e)); setPost(p => p ?? null) }
  }
  useEffect(() => { load() }, [id])

  const send = async () => {
    if (!text.trim()) return
    setBusy(true)
    try { await api.addComment(me, id, text); setText(''); setList(await api.comments(id)); onChanged?.() } catch (e) { toast(errorText(e)) } finally { setBusy(false) }
  }
  const reactTo = async emoji => {
    const before = post.reactions || {}
    const target = !emoji || before[me] === emoji ? null : emoji
    const next = { ...before }; if (target) next[me] = target; else delete next[me]
    setPost({ ...post, reactions: next, likeIds: Object.keys(next) })
    try { target ? await api.react(me, id, target) : await api.unlike(me, id); onChanged?.() } catch (e) { toast(errorText(e)); load() }
  }
  const toggleLike = () => reactTo(post.likeIds.includes(me) ? null : '❤️')

  return (
    <Sheet full onClose={onClose} title="Post" right={post && post.user_id === me && <button class="icon-btn" style="color:var(--red)" onClick={() => setDel(true)} aria-label="Elimina"><Icon name="trash" size={19} /></button>}>
      <div style="overflow-y:auto;flex:1">
        {post === undefined ? <Spinner /> : post === null ? <Empty icon="info" title="Post non più disponibile" text="È stato eliminato." /> : (
          <>
            <PostCard p={post} me={me} full onLike={toggleLike} onReact={reactTo} />
            <div style="margin-top:14px">
              {list.length === 0 && <div class="sub center" style="padding:14px">Nessun commento</div>}
              {list.map(c => (
                <div class="row" style="align-items:flex-start;padding:8px 0">
                  <Avatar profile={c.profiles} sm />
                  <div class="grow">
                    <div><b style="font-size:14px">{nameOf(c.profiles)}</b> <span class="sub">{timeAgo(c.created_at)}</span></div>
                    <div style="white-space:pre-wrap">{c.text}</div>
                  </div>
                  {c.user_id === me && <button class="icon-btn" style="width:30px;height:30px;color:var(--sub)" onClick={async () => {
                    try { await api.deleteComment(c.id); setList(list.filter(x => x.id !== c.id)); onChanged?.() } catch (e) { toast(errorText(e)) }
                  }} aria-label="Elimina commento"><Icon name="x" size={16} /></button>}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      {post && (
        <div class="row" style="padding-top:10px">
          <input class="field grow" placeholder="Scrivi un commento" value={text} onInput={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && send()} />
          <button class="btn" disabled={busy || !text.trim()} onClick={send}>Invia</button>
        </div>
      )}
      {del && <Confirm title="Eliminare il post?" ok="Elimina" danger onClose={() => setDel(false)}
        onOk={async () => { try { await api.deletePost(post); onChanged?.(); onClose() } catch (e) { toast(errorText(e)) } }} />}
    </Sheet>
  )
}

// =====================================================================
// Amici
// =====================================================================

function FriendsList({ me, onChanged, onProfile }) {
  const [rows, setRows] = useState(null)
  const [q, setQ] = useState('')
  const [results, setResults] = useState([])
  const [remove, setRemove] = useState(null)
  const load = async () => { try { setRows(await api.friendships(me)) } catch (e) { toast(errorText(e)); setRows([]) } }
  useEffect(() => { load() }, [])
  useEffect(() => {
    let on = true
    const t = setTimeout(async () => { try { const r = await api.searchUsers(q, me); on && setResults(r) } catch { } }, 300)
    return () => { on = false; clearTimeout(t) }
  }, [q])

  const rel = id => rows?.find(r => r.other?.id === id)
  const act = async fn => { try { await fn(); await load(); onChanged?.() } catch (e) { toast(errorText(e)) } }
  const incoming = (rows || []).filter(r => r.status !== 'accepted' && r.addressee === me)
  const outgoing = (rows || []).filter(r => r.status !== 'accepted' && r.requester === me)
  const friends = (rows || []).filter(r => r.status === 'accepted')

  return (
    <>
      <div class="row" style="position:relative;margin-bottom:12px">
        <input class="field" placeholder="Cerca per nome utente" value={q} onInput={e => setQ(e.target.value)} style="padding-left:40px" autocapitalize="off" />
        <span style="position:absolute;left:12px;top:13px;color:var(--sub)"><Icon name="search" size={20} /></span>
      </div>
      {q.trim().length >= 2 && (
        <div class="card" style="padding:4px 14px;margin-bottom:14px">
          {results.length === 0 && <div class="sub" style="padding:12px 0">Nessun utente trovato</div>}
          {results.map(p => {
            const r = rel(p.id)
            return (
              <div class="list-item">
                <Avatar profile={p} sm />
                <div class="grow"><div class="ellipsis">{nameOf(p)}</div><div class="sub">@{p.username}</div></div>
                {!r ? <button class="btn sm" onClick={() => act(() => api.sendRequest(me, p.id))}><Icon name="userplus" size={16} /> Aggiungi</button>
                  : <span class="sub">{r.status === 'accepted' ? 'Amici' : r.requester === me ? 'Inviata' : 'Ti ha scritto'}</span>}
              </div>
            )
          })}
        </div>
      )}
      {rows == null ? <Spinner /> : <>
        {incoming.length > 0 && <Section title="Richieste ricevute">{incoming.map(r => (
          <div class="list-item">
            <Avatar profile={r.other} sm /><div class="grow ellipsis">{nameOf(r.other)}</div>
            <button class="btn sm" onClick={() => act(() => api.acceptRequest(r.id))}>Accetta</button>
            <button class="icon-btn" onClick={() => act(() => api.removeFriendship(r.id))} aria-label="Rifiuta"><Icon name="x" size={18} /></button>
          </div>))}</Section>}
        <Section title={`Amici (${friends.length})`}>
          {friends.length === 0 && <div class="sub" style="padding:12px 0">Cerca il nome utente di un amico qui sopra.</div>}
          {friends.map(r => (
            <div class="list-item">
              <button class="row grow" style="text-align:left" onClick={() => onProfile?.(r.other?.id)}><Avatar profile={r.other} sm /><div class="grow"><div class="ellipsis">{nameOf(r.other)}</div><div class="sub">@{r.other?.username}</div></div></button>
              <button class="icon-btn" style="color:var(--sub)" onClick={() => setRemove(r)} aria-label="Rimuovi"><Icon name="more" size={18} /></button>
            </div>))}
        </Section>
        {outgoing.length > 0 && <Section title="Richieste inviate">{outgoing.map(r => (
          <div class="list-item">
            <Avatar profile={r.other} sm /><div class="grow ellipsis">{nameOf(r.other)}</div>
            <button class="btn ghost sm" onClick={() => act(() => api.removeFriendship(r.id))}>Annulla</button>
          </div>))}</Section>}
      </>}
      {remove && <Confirm title={`Rimuovere ${nameOf(remove.other)}?`} text="Non vedrete più i post l'uno dell'altro." ok="Rimuovi" danger
        onOk={() => act(() => api.removeFriendship(remove.id))} onClose={() => setRemove(null)} />}
    </>
  )
}

const Section = ({ title, children }) => (
  <div style="margin-bottom:14px"><div class="sub" style="margin:0 4px 6px;font-weight:600">{title}</div><div class="card" style="padding:4px 14px">{children}</div></div>
)

// =====================================================================
// Novità
// =====================================================================

export function ActivityTab({ me, onOpenPost, onCount, onClose }) {
  const [items, setItems] = useState(null)
  const [err, setErr] = useState(null)
  const load = async () => {
    setErr(null)
    try { const a = await api.activity(me); setItems(a); onCount?.(a.filter(x => x.kind === 'request').length) } catch (e) { setErr(errorText(e)) }
  }
  useEffect(() => { load() }, [])
  const accept = async f => { try { await api.acceptRequest(f.id); toast('Ora siete amici'); load() } catch (e) { toast(errorText(e)) } }
  const icon = k => k === 'like' ? 'heart' : k === 'comment' ? 'chat' : 'userplus'
  return (
    <div class="page" style="padding-top:10px">
      <div class="head"><h1>Novità</h1><div class="row" style="gap:2px"><button class="icon-btn" onClick={load} aria-label="Aggiorna"><Icon name="refresh" size={20} /></button>
        {onClose && <button class="icon-btn" onClick={onClose} aria-label="Chiudi"><Icon name="x" /></button>}</div></div>
      {err ? <Empty icon="info" title="Impossibile caricare" text={err}><button class="btn sm" onClick={load}>Riprova</button></Empty>
        : items == null ? <Spinner /> : items.length === 0 ? <Empty icon="bell" title="Niente di nuovo" text="Qui vedi richieste di amicizia, like e commenti." /> : (
          <div class="card" style="padding:4px 14px">
            {items.map(a => (
              <div class="list-item" onClick={() => a.postId && onOpenPost(a.postId, load)} style={a.postId ? 'cursor:pointer' : ''}>
                <div class="avatar sm" style={a.kind === 'like' ? 'color:var(--red);background:color-mix(in srgb,var(--red) 14%,transparent)' : ''}><Icon name={icon(a.kind)} size={16} /></div>
                <div class="grow"><b>{a.who}</b> <span>{a.text}</span><div class="sub">{a.kind === 'request' ? '' : timeAgo(a.at)}</div></div>
                {a.kind === 'request' && <button class="btn sm" onClick={() => accept(a.friendship)}>Accetta</button>}
              </div>
            ))}
          </div>
        )}
    </div>
  )
}
