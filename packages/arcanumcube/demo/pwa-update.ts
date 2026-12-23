export function registerPwaUpdates(): void {
    const revision = document.querySelector<HTMLMetaElement>('meta[name="pwa-revision"]')?.content ?? '';
    if (!revision || !('serviceWorker' in navigator)) return;

    const workers = navigator.serviceWorker;
    let interacted = false;
    let reloading = false;
    let checking: Promise<void> | undefined;

    const interactions = new AbortController();
    const markInteracted = () => {
        interacted = true;
        interactions.abort();
    };
    for (const type of ['pointerdown', 'keydown', 'click', 'wheel']) {
        document.addEventListener(type, markInteracted, {
            capture: true,
            passive: true,
            signal: interactions.signal,
        });
    }

    const reportVersion = () => workers.controller?.postMessage({ type: 'ARCANUMCUBE_PAGE_VERSION', revision });
    workers.addEventListener('controllerchange', reportVersion);
    workers.addEventListener('message', (event) => {
        if (
            event.source !== workers.controller ||
            event.data?.type !== 'ARCANUMCUBE_WORKER_VERSION' ||
            typeof event.data.revision !== 'string' ||
            event.data.revision === revision ||
            interacted ||
            reloading ||
            document.visibilityState !== 'visible'
        )
            return;
        reloading = true;
        window.location.reload();
    });

    const scope = new URL('./', document.baseURI);
    async function checkLatestVersion(): Promise<void> {
        const versionUrl = new URL('pwa-version.json', scope);
        versionUrl.searchParams.set('check', Date.now().toString(36));
        let latest: string | undefined;
        try {
            const response = await fetch(versionUrl, { cache: 'no-store' });
            if (response.ok) {
                const value = (await response.json())?.revision;
                if (typeof value === 'string' && /^[a-f0-9]{16}$/.test(value)) latest = value;
            }
        } catch {
            // Keep the registered worker when the version file is unavailable.
        }
        const registration = await workers.getRegistration(scope.href);
        const current = registration?.scope === scope.href ? registration : undefined;
        if (!latest && current) {
            await current.update();
            return;
        }
        const script = new URL('sw.js', scope);
        script.searchParams.set('v', latest ?? revision);
        const worker = current?.installing ?? current?.waiting ?? current?.active;
        if (worker?.scriptURL !== script.href || current?.updateViaCache !== 'none') {
            await workers.register(script, { scope: scope.href, updateViaCache: 'none' });
        }
    }

    const check = () => {
        reportVersion();
        if (!navigator.onLine || checking || reloading) return;
        checking = checkLatestVersion()
            .then(reportVersion)
            .catch((error) => console.warn('Could not check for an Arcanum Cube update', error))
            .finally(() => {
                checking = undefined;
            });
    };
    window.addEventListener('online', check);
    window.addEventListener('pageshow', check);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
    });
    check();
}
