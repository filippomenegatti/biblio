const CACHE = 'biblio-v13';
const ASSETS = ['./', 'index.html', 'style.css', 'core.js', 'app.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS))); self.skipWaiting(); });
// Le cache sono in comune con le altre app su filippomenegatti.github.io: si eliminano solo le vecchie di Biblio
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('biblio-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// Prima la rete, per avere sempre la versione aggiornata; se non risponde entro 4 secondi (segnale debole) o manca, la copia salvata
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    const r = await Promise.race([net.catch(() => null), new Promise(ok => setTimeout(ok, 4000, null))]);
    return r || (await cache.match(e.request, { ignoreSearch: true })) || net;
  })());
});
