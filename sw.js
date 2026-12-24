/* L'appli s'ouvre même sans réseau : ses fichiers sont gardés dans le téléphone (les photos des commandes sont rangées
   à part par appli.js). Changer VERSION à chaque mise à jour du site. */
const VERSION = 'kf3d-10';
const FICHIERS = ['./', 'index.html', 'style.css', 'appli.js', 'manifest.webmanifest', 'icone-192.png', 'icone-180.png', 'police/lilita.woff2', 'police/bangers.woff2',
  'police/pacifico.woff2', 'police/nunito-400.woff2', 'police/nunito-700.woff2', 'police/nunito-800.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(L => Promise.all(L.filter(n => n.startsWith('kf3d-') && n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;     // le tableur : toujours en direct
  const page = e.request.mode === 'navigate';
  const reseau = fetch(e.request).then(r => { if (r.ok) { const copie = r.clone(); caches.open(VERSION).then(c => c.put(page ? 'index.html' : e.request, copie)); } return r; });
  const garde = () => caches.match(page ? 'index.html' : e.request, { ignoreSearch: true });
  if (/\.woff2$|\.png$/.test(u.pathname)) e.respondWith(garde().then(r => { if (r) reseau.catch(() => {}); return r || reseau; }));
  else e.respondWith(Promise.race([reseau, new Promise((_, non) => setTimeout(non, 4000))]).catch(() => garde().then(r => r || reseau)));
});
