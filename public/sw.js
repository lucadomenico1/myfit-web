// Service worker: l'app si apre anche senza rete (i dati si sincronizzano quando torna internet)
const CACHE = 'myfit-v2';
self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // Supabase: sempre dalla rete
  if (url.pathname.includes('/android/')) return; // APK e versione: sempre freschi
  if (req.mode === 'navigate') {
    // Pagina: prima la rete (così gli aggiornamenti arrivano subito), poi la copia salvata
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(req, c)); return r; })
      .catch(() => caches.match(req).then(r => r || caches.match('./'))));
    return;
  }
  // File dell'app: copia salvata, aggiornata in background
  e.respondWith(caches.match(req).then(cached => {
    const net = fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(req, c)); } return r; }).catch(() => cached);
    return cached || net;
  }));
});

// Notifica di fine recupero
self.addEventListener('push', e => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { }
  e.waitUntil(self.registration.showNotification(d.title || 'Recupero finito', {
    body: d.body || 'Tocca a te!', tag: d.tag || 'rest', renotify: true, icon: 'icon-192.png', badge: 'icon-192.png', vibrate: [300, 150, 300]
  }))
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const c = list[0]
    return c ? c.focus() : self.clients.openWindow('./')
  }))
})
