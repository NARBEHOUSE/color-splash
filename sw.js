// The Hub library is checked first, including on the first offline visit.
// Standalone players can still reopen books they previously used, without
// having to download the Hub library or replacing their saved custom pages.
'use strict';
const COLOR_CACHE = 'narbe-color-splash-v1';
const HUB_LIBRARY = 'benny-offline-library-v1';
const scope = new URL(self.registration.scope);

self.bennyStandaloneFetch = async request => {
    const url = new URL(request.url);
    const file = url.pathname.startsWith(scope.pathname) && (url.pathname === scope.pathname ||
        /\.(?:css|js|html|json|svg)$/.test(url.pathname)) && !/\/(?:sw\.js|offline\.json)$/.test(url.pathname);
    const shared = /^\/bennyshub\/(?:shared|images)\/.+\.(?:js|css|woff2?|png|svg)$/.test(url.pathname);
    if (url.origin !== scope.origin || !(file || shared)) return fetch(request);
    try {
        const response = await fetch(request);
        if (response.status === 200 && response.type === 'basic') {
            // Storage may be unavailable. The online game must still work.
            try { await (await caches.open(COLOR_CACHE)).put(request, response.clone()); } catch {}
        }
        return response;
    } catch (error) {
        const hit = await caches.match(request, { cacheName: COLOR_CACHE, ignoreSearch: true });
        if (hit) return hit;
        throw error;
    }
};

importScripts('/bennyshub/shared/game-offline-sw.js');

self.addEventListener('message', event => {
    const message = event.data;
    if (message?.type !== 'cache-book' || !Array.isArray(message.urls) ||
        !event.source?.url?.startsWith(scope.href)) return;
    const books = new URL('library/books/', scope);
    const urls = new Set(message.urls.filter(url => typeof url === 'string' && url.startsWith(books.href) &&
        /^[a-z0-9-]+\/(?:book\.json|pages\/[\w-]+\.(?:json|svg))$/.test(url.slice(books.href.length))));
    event.waitUntil(Promise.all([...urls].map(async url => {
        try {
            if (await caches.match(url, { cacheName: HUB_LIBRARY, ignoreVary: true })) return;
            await self.bennyStandaloneFetch(new Request(url));
        } catch {} // Prefetch is optional, including while disconnected.
    })));
});
