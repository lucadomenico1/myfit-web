import { sb } from './supabase.js'

// Stesse tabelle e stesso formato dei post dell'app Android
const POST_SELECT = 'id,user_id,kind,title,body,data,photo_path,created_at,profiles!posts_user_id_fkey(id,username,display_name),likes(user_id),comments(count)'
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

export const like = async (me, postId) => ok(await sb.from('likes').insert({ post_id: postId, user_id: me }))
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
  const likes = ok(await sb.from('likes').select(`post_id,user_id,created_at,profiles(${PROFILE}),posts!inner(user_id,title)`)
    .eq('posts.user_id', me).neq('user_id', me).order('created_at', { ascending: false }).limit(20))
  likes.forEach(l => out.push({ kind: 'like', who: nameOf(l.profiles), text: `ha messo mi piace a "${l.posts?.title || ''}"`, postId: l.post_id, at: l.created_at }))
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
