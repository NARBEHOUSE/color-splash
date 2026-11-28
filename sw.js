/**
 * NARBE Color Splash - offline cache.
 *
 * Network first, so an updated game or page is always used when it can be
 * reached; the cache is only the fallback when there is no connection. Each
 * book is kept after it has been opened once (the game sends its file list),
 * so its pages reopen without Wi-Fi. Scoped to this game's folder.
 */
const CACHE = 'narbe-color-splash-v1';

self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => {
    e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.indexOf('narbe-color-splash-') === 0 && k !== CACHE).map(k => caches.delete(k))))
        .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
    const req = e.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    e.respondWith(fetch(req).then(res => {
        if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
    }).catch(() => caches.match(req).then(hit => hit || Promise.reject(new Error('offline')))));
});

self.addEventListener('message', e => {
    const msg = e.data || {};
    if (msg.type !== 'cache-book' || !Array.isArray(msg.urls)) return;
    caches.open(CACHE).then(c => Promise.all(msg.urls.map(u => fetch(u).then(r => r.ok ? c.put(u, r) : null).catch(() => null))));
});
