// Guarda só as telas do app (nunca os dados), para abrir mesmo sem internet.
const VER = 'gp-1', ARQ = ['./', 'index.html', 'config.js', 'app.js', 'estilo.css', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VER).then(c => c.addAll(ARQ)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('gp-') && k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // A volta do login traz um código no endereço: esse endereço nunca é guardado.
  e.respondWith(fetch(e.request).then(r => { if (r.ok && !u.search) { const c = r.clone(); caches.open(VER).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.open(VER).then(c => c.match(e.request, { ignoreSearch: true }))));
});
