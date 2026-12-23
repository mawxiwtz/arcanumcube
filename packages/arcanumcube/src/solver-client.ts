import workerUrl from './solver-worker.ts?worker&url';
import type { Twist } from '@arcanumcube/core';
import type { SolveOptions, SolverRequest, SolverResponse } from './solver-protocol.js';

function createWorker(): Worker {
    const url = new URL(workerUrl, document.baseURI);
    if (url.origin === location.origin) return new Worker(url, { type: 'module' });

    // Module workers must be same-origin, even when the library is loaded from a CDN.
    const bootstrap = URL.createObjectURL(
        new Blob([`import ${JSON.stringify(url.href)};`], { type: 'text/javascript' }),
    );
    try {
        return new Worker(bootstrap, { type: 'module' });
    } finally {
        URL.revokeObjectURL(bootstrap);
    }
}

export class SolverClient {
    #worker?: Worker;
    #stopDraining?: () => void;
    #cancel?: (reason: unknown) => void;

    solve(request: SolverRequest, options: SolveOptions): Promise<Twist[]> {
        if (this.#cancel) return Promise.reject(new Error('A solve is already in progress'));
        return new Promise((resolve, reject) => {
            options.signal?.throwIfAborted();
            this.#stopDraining?.();
            const worker = (this.#worker ??= createWorker());
            const cleanup = () => {
                options.signal?.removeEventListener('abort', abort);
                worker.onmessage = worker.onerror = worker.onmessageerror = null;
                this.#cancel = undefined;
            };
            const fail = (reason: unknown, terminate = false) => {
                cleanup();
                if (terminate) {
                    worker.terminate();
                    this.#worker = undefined;
                }
                reject(reason);
            };
            let cooperative = false;
            const abort = () => {
                if (!cooperative) return fail(options.signal?.reason, true);
                // Reuse the cached model once the worker acknowledges completion.
                // A replacement solve or a stalled plugin must never consume a late answer.
                fail(options.signal?.reason);
                const finish = () => {
                    clearTimeout(timer);
                    worker.onmessage = worker.onerror = worker.onmessageerror = null;
                    this.#stopDraining = undefined;
                };
                const stop = () => {
                    finish();
                    worker.terminate();
                    this.#worker = undefined;
                };
                const timer = setTimeout(stop, 1000);
                this.#stopDraining = stop;
                worker.onerror = worker.onmessageerror = stop;
                worker.onmessage = ({ data }: MessageEvent<SolverResponse>) => {
                    if (data.type !== 'progress') finish();
                };
                worker.postMessage('abort');
            };
            this.#cancel = (reason) => fail(reason, true);
            worker.onmessage = ({ data }: MessageEvent<SolverResponse>) => {
                if (data.type === 'answer') {
                    cleanup();
                    resolve([...data.answer]);
                } else if (data.type === 'error') fail(new Error(data.message));
                else {
                    try {
                        cooperative = data.cooperativeAbort === true;
                        options.onProgress?.(data.progress);
                    } catch (error) {
                        fail(error, true);
                    }
                }
            };
            worker.onerror = (error) => fail(new Error(error.message || 'Solver Worker failed'), true);
            worker.onmessageerror = () => fail(new Error('Unable to read the solver response'), true);
            options.signal?.addEventListener('abort', abort, { once: true });
            try {
                worker.postMessage(request);
            } catch (error) {
                fail(error);
            }
        });
    }

    dispose(): void {
        this.#stopDraining?.();
        this.#cancel?.(new Error('Cube has been disposed'));
        this.#worker?.terminate();
        this.#worker = undefined;
    }
}
