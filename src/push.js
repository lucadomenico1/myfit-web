import { sb, SUPABASE_URL } from './supabase.js'

// Notifica "Recupero finito" mandata dal server: suona anche a schermo bloccato.
// Su iPhone funziona solo con l'app aggiunta alla schermata Home (iOS 16.4 o successivo).

const FN = `${SUPABASE_URL}/functions/v1/rest-push`
const LS = 'myfit_push_on'

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const pushEnabled = () => localStorage.getItem(LS) === '1' && pushSupported() && Notification.permission === 'granted'

const b64ToBytes = s => {
  const pad = '='.repeat((4 - s.length % 4) % 4)
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, c => c.charCodeAt(0))
}

/** Chiede il permesso e iscrive questo telefono alle notifiche */
export async function enablePush() {
  if (!pushSupported()) throw new Error(isIos() && !isStandalone() ? 'Prima aggiungi MyFit alla schermata Home e aprila da lì.' : 'Questo browser non supporta le notifiche.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Notifiche non consentite. Puoi attivarle da Impostazioni → Notifiche → MyFit.')
  const reg = await navigator.serviceWorker.ready
  const r = await fetch(FN)
  if (!r.ok) throw new Error('Servizio notifiche non disponibile')
  const { publicKey } = await r.json()
  let sub = await reg.pushManager.getSubscription()
  if (sub && sub.options?.applicationServerKey) {
    const cur = new Uint8Array(sub.options.applicationServerKey), want = b64ToBytes(publicKey)
    if (cur.length !== want.length || cur.some((b, i) => b !== want[i])) { await sub.unsubscribe(); sub = null }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) })
  const j = sub.toJSON()
  const { error } = await sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth })
  if (error) throw error
  localStorage.setItem(LS, '1')
}

export async function disablePush() {
  localStorage.removeItem(LS)
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    if (sub) { await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe() }
  } catch { }
}

/** Prenota la notifica per la fine del recupero; restituisce l'id per cancellarla */
export async function scheduleRest(endMs, body) {
  if (!pushEnabled()) return null
  try {
    const { data, error } = await sb.from('rest_alarms').insert({ fire_at: new Date(endMs).toISOString(), title: 'Recupero finito ⏱️', body: body.slice(0, 200) }).select('id').single()
    if (error) return null
    // Sveglia subito la funzione, così il recupero breve è puntuale
    fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', keepalive: true }).catch(() => { })
    return data.id
  } catch { return null }
}

export async function cancelRest(id) {
  if (!id) return
  try { await sb.from('rest_alarms').delete().eq('id', id) } catch { }
}
