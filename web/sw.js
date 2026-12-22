// Service worker del Calendario di famiglia: funzionamento offline e notifiche push.
// Cambia VERSION a ogni rilascio per aggiornare la cache.
const VERSION = 'v0.17.0';
const CACHE = 'calendario-' + VERSION;
// Solo '/': Cloudflare reindirizza /index.html, e una risposta reindirizzata non può aprire la pagina offline
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js?sri=1'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('supabase.co')) return; // dati sempre dalla rete
  if (req.mode === 'navigate') {
    // Pagina: prima la rete (per avere sempre l'ultima versione), poi la copia salvata
    e.respondWith(fetch(req).then((res) => {
      // si salva solo la pagina vera: non errori, reindirizzamenti o altri file aperti direttamente
      if (res.ok && !res.redirected && url.pathname === '/') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('/', copy)); }
      return res;
    }).catch(() => caches.match('/')));
    return;
  }
  // File statici, font e libreria: copia salvata subito, aggiornata in background
  e.respondWith(caches.match(req).then((hit) => {
    const net = fetch(req).then((res) => {
      if (res.ok || (res.type === 'opaque' && !url.hostname.endsWith('jsdelivr.net'))) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Calendario di famiglia', {
    body: d.body || '', tag: d.tag, renotify: !!d.tag, icon: '/icons/icon-192.png', badge: '/icons/badge-96.png',
    data: { url: d.url || '/' }, lang: 'it',
  }));
});

// Tocco su una notifica: porta l'app al giorno indicato. Se è già aperta non la ricarica (si perderebbe ciò che si
// sta scrivendo): lascia la destinazione nella cache e l'avvisa; l'app la legge anche quando si risveglia.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil((async () => {
    try { await (await caches.open(CACHE)).put('/__apri', new Response(JSON.stringify({ url, t: Date.now() }))); } catch { /* resta l'indirizzo */ }
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = list.find((c) => 'focus' in c);
    if (open) { open.postMessage({ tipo: 'apri' }); try { return await open.focus(); } catch { /* si apre una finestra nuova */ } }
    return self.clients.openWindow(url);
  })());
});
