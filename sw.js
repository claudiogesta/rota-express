// Permite abrir o app sem internet. Endereços e mapas não são guardados aqui.
const CACHE = 'rota-express-v4';
const APP = ['./', 'index.html', 'style.css', 'app.js', 'icones.js', 'db.js', 'parser.js', 'ocr.js', 'rota.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const BIBLIOTECAS = ['https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js', 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(async c => { await c.addAll(APP); await c.addAll(BIBLIOTECAS).catch(() => {}); }).then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('rota-express') && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim())));

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  const proprio = u.origin === location.origin;
  // Leitor de OCR (biblioteca e idioma) também fica guardado depois do 1º uso.
  const biblioteca = ['cdn.jsdelivr.net', 'tessdata.projectnaptha.com'].includes(u.hostname);
  if (e.request.method !== 'GET' || !(proprio || biblioteca)) return;
  const rede = () => (proprio ? fetch(e.request) : fetch(e.request.url, { mode: 'cors' })).then(r => {
    if (r.ok) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); }
    return r;
  });
  e.respondWith(proprio
    ? rede().catch(() => caches.match(e.request, { ignoreSearch: true }))
    : caches.match(e.request).then(r => r || rede()));
});
