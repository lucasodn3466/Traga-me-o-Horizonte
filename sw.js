// Tenta a internet por até 4 s (para pegar órbita nova); sem ela, usa a cópia guardada.
const CACHE = 'ceu-1', ARQ = ['./', 'index.html', 'estilo.css', 'astro.js', 'dados.js', 'app.js', 'orbita.json', 'manifest.webmanifest', 'icone-180.png', 'icone-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQ.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('ceu-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), guardado = await c.match(e.request, { ignoreSearch: true });
    const rede = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!guardado) return rede;
    return Promise.race([rede.then(r => r.ok ? r : guardado), new Promise(f => setTimeout(f, 4000, guardado))]).catch(() => guardado);
  })());
});
