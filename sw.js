// Cada versão é guardada inteira de uma vez, para nunca misturar arquivos de versões diferentes.
// Só a órbita tenta a internet primeiro, por até 4 s.
const CACHE = 'ceu-3', ARQ = ['./', 'index.html', 'visual.css', 'astro.js', 'mapa.js', 'ceu.js', 'orbita.json', 'manifest.webmanifest', 'icone-180.png', 'icone-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQ.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('ceu-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), guardado = await c.match(e.request, { ignoreSearch: true });
    if (!guardado) return fetch(e.request);
    if (!e.request.url.includes('orbita.json')) return guardado;
    const rede = fetch(e.request, { cache: 'no-cache' }).then(async r => { if (!r.ok) return guardado; await c.put(e.request, r.clone()); return r; }).catch(() => guardado);
    return Promise.race([rede, new Promise(f => setTimeout(f, 4000, guardado))]);
  })());
});
