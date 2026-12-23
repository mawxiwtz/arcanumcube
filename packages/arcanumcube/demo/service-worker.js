/* global __CACHE_REVISION__, __PRECACHE_FILES__, __ON_DEMAND_FILES__ */
const scope = self.registration.scope;
const cachePrefix = 'arcanumcube-demo:' + scope + ':';
const cacheName = cachePrefix + __CACHE_REVISION__;
const entry = new URL('index.html', scope).href;
const precache = __PRECACHE_FILES__.map((file) => new URL(file, scope).href);
const onDemand = new Set(__ON_DEMAND_FILES__.map((file) => new URL(file, scope).href));
const appFiles = new Set([...precache, ...onDemand]);
const clientVersions = new Map();
const revision = __CACHE_REVISION__;
let cleaning;

self.addEventListener('install', (event) => {
    event.waitUntil(
        (async () => {
            const requestedRevision = new URL(self.location.href).searchParams.get('v');
            if (requestedRevision && requestedRevision !== revision)
                throw new Error('Arcanum Cube worker revision does not match its requested version');
            const cache = await caches.open(cacheName);
            await cache.addAll(precache.map((url) => new Request(url, { cache: 'reload' })));
            const page = await (await cache.match(entry))?.text();
            // nginx may briefly serve a mix of builds while files are being uploaded.
            if (!page?.includes(`name="pwa-revision" content="${revision}"`))
                throw new Error('Arcanum Cube update files are from different builds');
            await self.skipWaiting();
        })()
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

async function previousCaches() {
    const keys = (await caches.keys()).filter((key) => key.startsWith(cachePrefix));
    const current = keys.indexOf(cacheName);
    return current < 0 ? [] : keys.slice(0, current);
}

async function cleanPreviousVersions() {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // A tab that has not reported its version may still be using an older build.
    const scoped = windows.filter(({ url }) => url.startsWith(scope));
    const clientIds = new Set(scoped.map(({ id }) => id));
    for (const id of clientVersions.keys()) {
        if (!clientIds.has(id)) clientVersions.delete(id);
    }
    if (scoped.some(({ id }) => clientVersions.get(id) !== revision)) return;
    const previous = (await previousCaches()).reverse();
    if (!previous.length) return;
    const cache = await caches.open(cacheName);
    for (const url of onDemand) {
        if (await cache.match(url)) continue;
        for (const key of previous) {
            const response = await caches.match(url, { cacheName: key });
            if (response) {
                await cache.put(url, response);
                break;
            }
        }
    }
    await Promise.all(previous.map((key) => caches.delete(key)));
}

self.addEventListener('message', (event) => {
    if (event.data?.type !== 'ARCANUMCUBE_PAGE_VERSION' || !event.source?.id) return;
    clientVersions.set(event.source.id, event.data.revision);
    event.source.postMessage({ type: 'ARCANUMCUBE_WORKER_VERSION', revision });
    cleaning ??= cleanPreviousVersions()
        .catch(() => {})
        .finally(() => {
            cleaning = undefined;
        });
    event.waitUntil(cleaning);
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET' || request.headers.has('Range')) return;
    const url = new URL(request.url);
    const path = url.origin + url.pathname;
    if (request.mode === 'navigate') {
        if (path === scope || path === entry) {
            event.respondWith(
                caches.open(cacheName).then(async (cache) => (await cache.match(entry)) ?? fetch(request))
            );
        }
        return;
    }
    const isCurrent = appFiles.has(request.url);
    if (!isCurrent && !path.startsWith(new URL('assets/', scope).href)) return;

    event.respondWith(
        (async () => {
            const cache = await caches.open(cacheName);
            const cached = await cache.match(request);
            if (cached) return cached;
            for (const key of (await previousCaches()).reverse()) {
                const previous = await caches.match(request, { cacheName: key });
                if (previous) {
                    if (onDemand.has(request.url)) await cache.put(request, previous.clone()).catch(() => {});
                    return previous;
                }
            }
            const response = await fetch(request);
            if (response.ok && onDemand.has(request.url)) {
                // Quota or storage failures should still let the current request succeed.
                await cache.put(request, response.clone()).catch(() => {});
            }
            return response;
        })()
    );
});
