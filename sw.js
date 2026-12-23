const CACHE_VERSION = 'astrometeo-v3';

const CORE_PRECACHE = [
    './',
    './index.html',
    './manifest.json',
    './css/style.css',
    './js/main.js',
    './assets/icon-192.png',
    './assets/icon-512.png'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_VERSION)
            .then(cache => Promise.allSettled(
                CORE_PRECACHE.map(url => cache.add(url))
            ))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(
                keys
                    .filter(key => key !== CACHE_VERSION)
                    .map(key => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

function isCacheable(response) {
    return Boolean(response && response.ok && response.status === 200);
}

async function networkFirst(request, { noStore = false, fallbackIndex = false, ignoreSearch = false } = {}) {
    const cache = await caches.open(CACHE_VERSION);
    const url = new URL(request.url);
    const cacheKey = ignoreSearch ? `${url.origin}${url.pathname}` : request;

    try {
        const fetchOpts = noStore ? { cache: 'no-store' } : undefined;
        const response = await fetch(request, fetchOpts);
        if (isCacheable(response)) {
            cache.put(cacheKey, response.clone());
        }
        return response;
    } catch {
        const cached = await cache.match(cacheKey, ignoreSearch ? { ignoreSearch: true } : undefined);
        if (cached) return cached;
        if (fallbackIndex) {
            return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
        }
        return Response.error();
    }
}

async function staleWhileRevalidate(request) {
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(request);
    const networkPromise = fetch(request)
        .then(response => {
            if (isCacheable(response)) {
                cache.put(request, response.clone());
            }
            return response;
        })
        .catch(() => null);

    return cached || (await networkPromise) || Response.error();
}

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    // Externé API, mapové dlaždice, CDN fonty a radar necháme priamo na prehliadači
    if (url.origin !== self.location.origin) return;

    const scopePath = new URL(self.registration.scope).pathname;
    const isData = url.pathname.startsWith(`${scopePath}data/`);
    const isAsset = url.pathname.startsWith(`${scopePath}assets/`);

    if (isData) {
        // Živé SHMÚ/ALADIN dáta: vždy čerstvé zo siete, offline fallback bez ?t= parametra
        event.respondWith(networkFirst(request, { noStore: true, ignoreSearch: true }));
        return;
    }

    if (isAsset) {
        // Fotky Srdca, Mesiaca a ikony: okamžite z cache + tichá obnova na pozadí
        event.respondWith(staleWhileRevalidate(request));
        return;
    }

    // HTML, CSS, JS, manifest: network-first (žiadny zaseknutý starý JS po deployi)
    event.respondWith(networkFirst(request, {
        fallbackIndex: request.mode === 'navigate'
    }));
});
