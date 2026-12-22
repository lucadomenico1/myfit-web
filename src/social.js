import { sb } from './supabase.js'

// Stesse tabelle e stesso formato dei post dell'app Android
const POST_SELECT = 'id,user_id,kind,title,body,data,photo_path,created_at,profiles!posts_user_id_fkey(id,username,display_name),likes(user_id,emoji),comments(count)'
const PROFILE = 'id,username,display_name'

const ok = ({ data, error }) => { if (error) throw error; return data }
export const nameOf = p => p ? (p.display_name || p.username) : 'Utente'
export const initials = p => (nameOf(p) || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()

export async function myProfile(uid) {
  return ok(await sb.from('profiles').select(PROFILE).eq('id', uid).limit(1))[0] || null
}
export async function createProfile(uid, username, displayName) {
  return ok(await sb.from('profiles').insert({ id: uid, username: username.trim().toLowerCase(), display_name: displayName.trim() }).select(PROFILE).single())
}
export async function updateDisplayName(uid, name) {
  ok(await sb.from('profiles').update({ display_name: name.trim() }).eq('id', uid))
}
export async function searchUsers(q, me) {
  q = q.trim().toLowerCase()
  if (q.length < 2) return []
  return ok(await sb.from('profiles').select(PROFILE).ilike('username', `%${q}%`).limit(20)).filter(p => p.id !== me)
}

export async function friendships(me) {
  const rows = ok(await sb.from('friendships').select('id,requester,addressee,status').order('created_at', { ascending: false }))
  const others = [...new Set(rows.map(r => r.requester === me ? r.addressee : r.requester))]
  const profs = others.length ? ok(await sb.from('profiles').select(PROFILE).in('id', others)) : []
  const map = Object.fromEntries(profs.map(p => [p.id, p]))
  const all = rows.map(r => ({ ...r, other: map[r.requester === me ? r.addressee : r.requester] }))
  // Una sola riga per persona: se vi siete scritti a vicenda tiene quella accettata e cancella i doppioni
  const byOther = new Map()
  all.forEach(r => { const k = r.requester === me ? r.addressee : r.requester; byOther.set(k, [...(byOther.get(k) || []), r]) })
  const keep = []
  for (const list of byOther.values()) {
    const best = list.find(r => r.status === 'accepted') || list[0]
    keep.push(best)
    list.filter(r => r.id !== best.id).forEach(r => { sb.from('friendships').delete().eq('id', r.id).then(() => { }, () => { }) })
  }
  return all.filter(r => keep.includes(r))
}
export async function sendRequest(me, to) {
  // Se l'altra persona ti ha già scritto, accetta la sua richiesta invece di crearne una nuova
  const ex = (await friendships(me)).find(r => r.requester === to || r.addressee === to)
  if (!ex) return ok(await sb.from('friendships').insert({ requester: me, addressee: to }))
  if (ex.status !== 'accepted' && ex.addressee === me) return acceptRequest(ex.id)
}
export const acceptRequest = async id => ok(await sb.from('friendships').update({ status: 'accepted' }).eq('id', id))
export const removeFriendship = async id => ok(await sb.from('friendships').delete().eq('id', id))

export async function feed(limit = 50) {
  return ok(await sb.from('posts').select(POST_SELECT).order('created_at', { ascending: false }).limit(limit)).map(toPost)
}
export async function getPost(id) {
  const r = ok(await sb.from('posts').select(POST_SELECT).eq('id', id).limit(1))[0]
  return r ? toPost(r) : null
}
function toPost(r) {
  return {
    ...r, author: r.profiles, likeIds: (r.likes || []).map(l => l.user_id),
    reactions: Object.fromEntries((r.likes || []).map(l => [l.user_id, l.emoji || '❤️'])),
    commentCount: r.comments?.[0]?.count || 0, data: r.data || {}
  }
}

export async function publish(me, { kind, title, body, data, photo }) {
  let photo_path = null
  if (photo) {
    photo_path = `${me}/${Date.now()}.jpg`
    ok(await sb.storage.from('photos').upload(photo_path, photo, { contentType: 'image/jpeg' }))
  }
  ok(await sb.from('posts').insert({ user_id: me, kind, title, body, data, ...(photo_path ? { photo_path } : {}) }))
}
export async function deletePost(post) {
  ok(await sb.from('posts').delete().eq('id', post.id))
  if (post.photo_path) { try { await sb.storage.from('photos').remove([post.photo_path]) } catch {} }
}

const photoCache = new Map()
export async function photoUrl(path) {
  const c = photoCache.get(path)
  if (c && c.exp > Date.now()) return c.url
  const { data } = await sb.storage.from('photos').createSignedUrl(path, 3600)
  if (data?.signedUrl) photoCache.set(path, { url: data.signedUrl, exp: Date.now() + 50 * 60000 })
  return data?.signedUrl
}

export const REACTIONS = ['❤️', '💪', '🔥', '👏', '😮']
export const like = (me, postId) => react(me, postId, '❤️')
export const react = async (me, postId, emoji) => ok(await sb.from('likes').upsert({ post_id: postId, user_id: me, emoji }, { onConflict: 'post_id,user_id' }))
/** Conteggio per emoji, dalla più usata */
export const reactionCounts = p => Object.entries(Object.values(p.reactions || {}).reduce((m, e) => ({ ...m, [e]: (m[e] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1])
export const unlike = async (me, postId) => ok(await sb.from('likes').delete().eq('post_id', postId).eq('user_id', me))

export async function comments(postId) {
  return ok(await sb.from('comments').select(`id,post_id,user_id,text,created_at,profiles(${PROFILE})`).eq('post_id', postId).order('created_at'))
}
export const addComment = async (me, postId, text) => ok(await sb.from('comments').insert({ post_id: postId, user_id: me, text: text.trim() }))
export const deleteComment = async id => ok(await sb.from('comments').delete().eq('id', id))

/** Novità: richieste, like e commenti ricevuti */
export async function activity(me) {
  const out = []
  const fr = await friendships(me)
  fr.filter(f => f.status !== 'accepted' && f.addressee === me).forEach(f =>
    out.push({ kind: 'request', who: nameOf(f.other), text: 'ti ha inviato una richiesta di amicizia', at: new Date().toISOString(), friendship: f }))
  const likes = ok(await sb.from('likes').select(`post_id,user_id,emoji,created_at,profiles(${PROFILE}),posts!inner(user_id,title)`)
    .eq('posts.user_id', me).neq('user_id', me).order('created_at', { ascending: false }).limit(20))
  likes.forEach(l => out.push({ kind: 'like', who: nameOf(l.profiles), text: `${!l.emoji || l.emoji === '❤️' ? 'ha messo mi piace a' : 'ha reagito ' + l.emoji + ' a'} "${l.posts?.title || ''}"`, postId: l.post_id, at: l.created_at }))
  const cm = ok(await sb.from('comments').select(`post_id,user_id,text,created_at,profiles(${PROFILE}),posts!inner(user_id)`)
    .eq('posts.user_id', me).neq('user_id', me).order('created_at', { ascending: false }).limit(20))
  cm.forEach(c => out.push({ kind: 'comment', who: nameOf(c.profiles), text: `ha commentato: ${c.text}`, postId: c.post_id, at: c.created_at }))
  return out.sort((a, b) => (a.kind === 'request' ? -1 : 0) - (b.kind === 'request' ? -1 : 0) || new Date(b.at) - new Date(a.at))
}

/** Classifica degli ultimi 7 giorni, dai post di allenamento */
export function leaderboard(posts) {
  const since = Date.now() - 7 * 86400000
  const map = new Map()
  posts.filter(p => p.kind === 'workout' && new Date(p.created_at).getTime() > since && p.author).forEach(p => {
    const r = map.get(p.user_id) || { author: p.author, workouts: 0, volume: 0 }
    r.workouts++; r.volume += Number(p.data?.volume) || 0
    map.set(p.user_id, r)
  })
  return [...map.values()].sort((a, b) => b.volume - a.volume)
}

/** Riduce la foto a max 1600 px, JPEG */
export async function compressImage(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null)
  const img = bmp || await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file) })
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return await new Promise(res => c.toBlob(res, 'image/jpeg', 0.82))
}

// ---------------------------------------------------------------------
// Profilo di un amico, schede condivise, sfide
// ---------------------------------------------------------------------

export async function friendProfile(id) {
  const [prof, stats, templates, posts] = await Promise.all([
    sb.from('profiles').select(PROFILE).eq('id', id).limit(1),
    sb.from('profile_stats').select('data,updated_at').eq('user_id', id).limit(1),
    sb.from('shared_templates').select('id,name,items').eq('user_id', id).order('name'),
    sb.from('posts').select(POST_SELECT).eq('user_id', id).order('created_at', { ascending: false }).limit(20)
  ])
  return { profile: ok(prof)[0] || null, stats: ok(stats)[0]?.data || null, templates: ok(templates), posts: ok(posts).map(toPost) }
}

export async function challenges() {
  const rows = ok(await sb.from('challenges').select('id,creator,title,metric,goal,starts_on,ends_on,challenge_members(user_id,status)').order('ends_on', { ascending: false }))
  if (!rows.length) return []
  const ids = [...new Set(rows.flatMap(r => (r.challenge_members || []).map(m => m.user_id)))]
  const profs = ids.length ? ok(await sb.from('profiles').select(PROFILE).in('id', ids)) : []
  const pmap = Object.fromEntries(profs.map(p => [p.id, p]))
  const minStart = rows.map(r => r.starts_on).sort()[0]
  const stats = ids.length ? ok(await sb.from('workout_stats').select('user_id,finished_at,minutes,sets,volume').in('user_id', ids).gte('finished_at', minStart + 'T00:00:00Z').limit(5000)) : []
  const localDay = iso => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  return rows.map(r => {
    const members = (r.challenge_members || []).map(m => {
      const mine = stats.filter(x => x.user_id === m.user_id && localDay(x.finished_at) >= r.starts_on && localDay(x.finished_at) <= r.ends_on)
      const progress = r.metric === 'workouts' ? mine.length : mine.reduce((t, x) => t + Number(r.metric === 'volume' ? x.volume : r.metric === 'sets' ? x.sets : x.minutes), 0)
      return { ...m, profile: pmap[m.user_id], progress }
    }).sort((a, b) => (b.status === 'joined') - (a.status === 'joined') || b.progress - a.progress)
    return { ...r, members }
  })
}

export async function createChallenge(me, { title, metric, goal, start, end, invite }) {
  const c = ok(await sb.from('challenges').insert({ creator: me, title: title.trim(), metric, goal: goal || null, starts_on: start, ends_on: end }).select('id').single())
  ok(await sb.from('challenge_members').insert([{ challenge_id: c.id, user_id: me, status: 'joined' }, ...invite.map(u => ({ challenge_id: c.id, user_id: u, status: 'invited' }))]))
}
export const joinChallenge = async (me, id) => ok(await sb.from('challenge_members').update({ status: 'joined' }).eq('challenge_id', id).eq('user_id', me))
export const leaveChallenge = async (me, id) => ok(await sb.from('challenge_members').delete().eq('challenge_id', id).eq('user_id', me))
export const deleteChallenge = async id => ok(await sb.from('challenges').delete().eq('id', id))

export const METRICS = { workouts: 'Allenamenti', volume: 'Volume (kg)', sets: 'Serie', minutes: 'Minuti di allenamento' }

// ---------------------------------------------------------------------
// Condivisione con gli amici: riepiloghi allenamenti, statistiche, schede
// (le righe della web app iniziano con "w", quelle dell'app Android con "s"/"t")
// ---------------------------------------------------------------------

const e1 = (kg, r) => (!kg || !r) ? 0 : r <= 1 ? kg : kg * (1 + r / 30)
const monday = d => { d = new Date(d); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime() }

export async function syncShared(me, state, findExercise) {
  const off = state.settings.shareStats === false
  const H = 'myfit_share_hash_' + me
  if (off) {
    if (localStorage.getItem(H) !== 'off') {
      await sb.from('workout_stats').delete().eq('user_id', me).like('workout_id', 'w%')
      await sb.from('shared_templates').delete().eq('user_id', me).like('id', 'w%')
      await sb.from('profile_stats').delete().eq('user_id', me)
      localStorage.setItem(H, 'off')
    }
    return
  }
  const done = state.workouts.filter(w => w.end)
  const since = Date.now() - 120 * 86400000
  const real = e => e.sets.filter(x => x.done && x.type !== 'W')
  const rows = done.filter(w => w.start >= since).map(w => ({
    user_id: me, workout_id: 'w' + w.id, finished_at: new Date(w.end).toISOString(),
    minutes: Math.round((w.end - w.start) / 60000),
    sets: w.exercises.reduce((t, e) => t + real(e).length, 0),
    volume: Math.round(w.exercises.reduce((t, e) => t + (e.type === 'C' ? 0 : real(e).reduce((a, x) => a + (x.kg || 0) * (x.reps || 0), 0)), 0))
  }))
  const thisMon = monday(Date.now())
  const wk = done.map(w => monday(w.start))
  const weeks = Array.from({ length: 8 }, (_, i) => { const m = thisMon - (7 - i) * 7 * 86400000; return wk.filter(x => Math.abs(x - m) < 86400000 * 0.6).length })
  const wset = new Set(wk.map(x => new Date(x).toDateString()))
  let streak = 0, cur = new Date(thisMon)
  if (!wset.has(cur.toDateString())) cur.setDate(cur.getDate() - 7)
  while (wset.has(cur.toDateString())) { streak++; cur.setDate(cur.getDate() - 7) }
  const best = {}
  done.forEach(w => w.exercises.forEach(e => { if (e.type === 'C') return; real(e).forEach(x => { if (!x.kg || !x.reps) return; const v = e1(x.kg, x.reps); if (!best[e.name] || v > best[e.name].e1rm) best[e.name] = { name: e.name, kg: x.kg, reps: x.reps, e1rm: Math.round(v * 10) / 10 } }) }))
  const stats = { total: done.length, weeks, streak, records: Object.values(best).sort((a, b) => b.e1rm - a.e1rm).slice(0, 12) }
  const tRows = state.templates.map(t => ({
    user_id: me, id: 'w' + t.id, name: (t.name || 'Scheda').slice(0, 80),
    items: t.items.map(i => { const ex = findExercise(i.name); return { name: i.name, primary: ex.p || '', secondary: (ex.s || []).join(','), type: ex.t === 'C' ? 'CARDIO' : ex.t === 'B' ? 'BODYWEIGHT' : 'STRENGTH', sets: i.sets, reps: i.reps, repsMax: i.repsMax || null, rest: i.rest || null } })
  }))
  const hash = JSON.stringify([rows, stats, tRows]).length + ':' + JSON.stringify([rows, stats, tRows]).split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)
  if (localStorage.getItem(H) === hash) return
  if (rows.length) ok(await sb.from('workout_stats').upsert(rows, { onConflict: 'user_id,workout_id' }))
  const remote = ok(await sb.from('workout_stats').select('workout_id').eq('user_id', me).like('workout_id', 'w%'))
  const keep = new Set(rows.map(r => r.workout_id))
  const gone = remote.map(r => r.workout_id).filter(id => !keep.has(id))
  if (gone.length) ok(await sb.from('workout_stats').delete().eq('user_id', me).in('workout_id', gone))
  ok(await sb.from('profile_stats').upsert({ user_id: me, data: stats, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }))
  if (tRows.length) ok(await sb.from('shared_templates').upsert(tRows, { onConflict: 'user_id,id' }))
  const rt = ok(await sb.from('shared_templates').select('id').eq('user_id', me).like('id', 'w%'))
  const tkeep = new Set(tRows.map(r => r.id))
  const tgone = rt.map(r => r.id).filter(id => !tkeep.has(id))
  if (tgone.length) ok(await sb.from('shared_templates').delete().eq('user_id', me).in('id', tgone))
  localStorage.setItem(H, hash)
}
