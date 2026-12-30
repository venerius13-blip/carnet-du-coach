// Garde l'application ouvrable sans réseau. La version en ligne passe toujours en premier.
const V = 'cdc-16', F = ['./', 'index.html', 'config.js', 'firebase.js', 'hote.js', 'manifest.webmanifest', 'icone-192.png', 'polices/barlow-400.woff2', 'polices/barlow-500.woff2', 'polices/barlow-600.woff2'];
addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(F.map(u => new Request(u, { cache: 'no-cache' }))))); skipWaiting(); });
addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('cdc-') && k !== V).map(k => caches.delete(k)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(V), garde = await c.match(e.request, { ignoreSearch: true });
    const reseau = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!garde) return reseau;
    return Promise.race([reseau, new Promise((_, n) => setTimeout(n, 3000))]).catch(() => garde);
  })());
});
