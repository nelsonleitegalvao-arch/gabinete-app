// Guarda só as telas do app (nunca os dados), para abrir mesmo sem internet.
// Mudou o app? Troque o número em VER: o celular baixa a versão nova e recarrega sozinho (26.12.26).
const VER = 'gp-8', ARQ = ['./', 'index.html', 'config.js', 'app.js', 'estilo.css', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VER).then(c => c.addAll(ARQ.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  const velhos = (await caches.keys()).filter(k => k.startsWith('gp-') && k !== VER);
  await Promise.all(velhos.map(k => caches.delete(k)));
  await self.clients.claim();
  if (!velhos.length) return; // primeira instalação: nada a recarregar
  // A volta do login traz um código no endereço: essa página não é recarregada.
  for (const c of await self.clients.matchAll({ type: 'window' })) if (!new URL(c.url).search) c.navigate(c.url).catch(() => { });
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // no-cache: sempre pergunta ao site se há versão nova, em vez de usar a cópia de 10 minutos do navegador.
  // A volta do login traz um código no endereço: esse endereço nunca é guardado.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok && !u.search) { const c = r.clone(); caches.open(VER).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.open(VER).then(c => c.match(e.request, { ignoreSearch: true }))));
});
