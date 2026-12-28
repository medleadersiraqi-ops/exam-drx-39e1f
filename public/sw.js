// Keeps a copy of the site's files for when the connection is weak or gone.
// The network always comes first, so a new version shows as soon as it is published.
const C = 'exam-v1', FILES = ['./', 'style.css', 'scenes.css', 'scenes-ar.js', 'scenes.js', 'app.js', 'icon.svg']
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(FILES))) })
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), font = u.hostname.endsWith('fonts.googleapis.com') || u.hostname.endsWith('fonts.gstatic.com')
  if (e.request.method !== 'GET' || u.pathname.startsWith('/api/') || !(font || u.origin === location.origin)) return
  e.respondWith((async () => {
    const c = await caches.open(C), old = await c.match(e.request, { ignoreSearch: !font })
    if (font && old) return old
    const net = fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r })
    if (!old) return net
    net.catch(() => {})
    const wait = new Promise(r => setTimeout(r, 6000, old))
    return Promise.race([net.then(r => r.status >= 500 ? old : r, () => old), wait])
  })())
})
