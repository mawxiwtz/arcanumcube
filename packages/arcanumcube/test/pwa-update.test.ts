import { deepEqual, equal, ok, rejects } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

test('a PWA update keeps old assets until existing windows switch versions', async () => {
    const scope = 'https://example.test/apps/cube/';
    const prefix = 'arcanumcube-demo:' + scope + ':';
    const oldAsset = scope + 'assets/old.js';
    const optional = scope + 'assets/weights-current.bin';
    const stores = new Map([
        [
            prefix + 'old',
            new Map([
                [oldAsset, 'old asset'],
                [optional, 'downloaded weights'],
            ]),
        ],
        ['other-app', new Map<string, string>()],
    ]);
    const windows = [
        { id: 'current', url: scope },
        { id: 'old', url: scope },
    ];
    const handlers = new Map<string, (event: object) => void>();
    let ready = false;
    let pageRevision = 'old';
    const workerLocation = { href: scope + 'sw.js?v=old' };
    let activated = false;
    const cacheKey = (request: Request | string) => (typeof request === 'string' ? request : request.url);
    const read = (value: string | undefined) => (value === undefined ? undefined : new Response(value));
    const source = readFileSync('packages/arcanumcube/demo/service-worker.js', 'utf8');
    runInNewContext(source, {
        __CACHE_REVISION__: 'current',
        __PRECACHE_FILES__: ['index.html', 'assets/current.js'],
        __ON_DEMAND_FILES__: ['assets/weights-current.bin'],
        self: {
            location: workerLocation,
            registration: { scope },
            addEventListener: (type: string, handler: (event: object) => void) => handlers.set(type, handler),
            async skipWaiting() {
                ok(ready);
                activated = true;
            },
            clients: {
                async claim() {},
                async matchAll() {
                    return windows;
                },
            },
        },
        caches: {
            async keys() {
                return [...stores.keys()];
            },
            async delete(key: string) {
                stores.delete(key);
            },
            async open(key: string) {
                const store = stores.get(key) ?? new Map<string, string>();
                stores.set(key, store);
                return {
                    async addAll(requests: Request[]) {
                        if (!ready) throw Error('Download failed');
                        for (const request of requests) {
                            store.set(
                                request.url,
                                request.url.endsWith('/index.html')
                                    ? `<meta name="pwa-revision" content="${pageRevision}" />`
                                    : 'current asset',
                            );
                        }
                    },
                    async match(request: Request | string) {
                        return read(store.get(cacheKey(request)));
                    },
                    async put(request: Request | string, response: Response) {
                        store.set(cacheKey(request), await response.text());
                    },
                };
            },
            async match(request: Request | string, { cacheName }: { cacheName: string }) {
                return read(stores.get(cacheName)?.get(cacheKey(request)));
            },
        },
        Request,
        URL,
        async fetch() {
            throw Error('Offline');
        },
    });

    function dispatch(type: string, event: object = {}) {
        let pending: Promise<unknown> | undefined;
        const wait = (promise: Promise<unknown>) => {
            pending = promise;
        };
        handlers.get(type)!({ ...event, waitUntil: wait, respondWith: wait });
        return pending!;
    }
    function report(id: string, revision: string) {
        return dispatch('message', {
            data: { type: 'ARCANUMCUBE_PAGE_VERSION', revision },
            source: {
                id,
                postMessage(message: { type: string; revision: string }) {
                    equal(message.type, 'ARCANUMCUBE_WORKER_VERSION');
                    equal(message.revision, 'current');
                },
            },
        });
    }
    async function fetchAsset(url: string) {
        const response = (await dispatch('fetch', { request: new Request(url) })) as Response;
        return response.text();
    }

    await rejects(dispatch('install'), /does not match its requested version/);
    equal(activated, false);
    workerLocation.href = scope + 'sw.js?v=current';
    await rejects(dispatch('install'), /Download failed/);
    equal(activated, false);
    ready = true;
    await rejects(dispatch('install'), /different builds/);
    equal(activated, false);
    pageRevision = 'current';
    await dispatch('install');
    equal(activated, true);

    await report('current', 'current');
    await report('old', 'old');
    equal(await fetchAsset(oldAsset), 'old asset');

    windows.pop();
    await report('current', 'current');
    deepEqual([...stores.keys()], ['other-app', prefix + 'current']);
    equal(await fetchAsset(optional), 'downloaded weights');
});
