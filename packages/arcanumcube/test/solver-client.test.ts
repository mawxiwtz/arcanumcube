import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ArcanumCubeCore } from '@arcanumcube/core';
import { SolverClient } from '../src/solver-client.js';
import type { SolverResponse } from '../src/solver-protocol.js';

test('cooperative abort reuses an acknowledged worker and isolates immediate restarts', async (t) => {
    const workers: Stub[] = [];
    class Stub {
        onmessage?: (event: { data: SolverResponse }) => void;
        stopped = false;
        messages: unknown[] = [];
        constructor() {
            workers.push(this);
        }
        terminate() {
            this.stopped = true;
        }
        postMessage(value: unknown) {
            this.messages.push(value);
        }
        progress() {
            this.onmessage?.({ data: { type: 'progress', cooperativeAbort: true, progress: { phase: 'searching' } } });
        }
    }
    const client = new SolverClient();
    t.after(() => client.dispose());
    for (const [key, value] of Object.entries({
        Worker: Stub,
        document: { baseURI: 'https://example.org/' },
        location: { origin: 'https://example.org' },
    })) {
        const original = Object.getOwnPropertyDescriptor(globalThis, key);
        Object.defineProperty(globalThis, key, { configurable: true, value });
        t.after(() => {
            if (original) Object.defineProperty(globalThis, key, original);
            else Reflect.deleteProperty(globalThis, key);
        });
    }
    const request = { snapshot: new ArcanumCubeCore().snapshot(), moduleUrl: 'solver.js', backend: 'cpu' as const };
    async function cancel() {
        const controller = new AbortController();
        const pending = client.solve(request, { signal: controller.signal });
        workers[0].progress();
        controller.abort();
        await assert.rejects(pending, { name: 'AbortError' });
        assert.equal(workers[0].messages.at(-1), 'abort');
    }
    await cancel();
    workers[0].onmessage?.({ data: { type: 'error', message: 'cancelled' } });
    await cancel();
    assert.equal(workers.length, 1);
    const next = client.solve(request, {});
    assert.equal(workers[0].stopped, true);
    workers[0].onmessage?.({ data: { type: 'answer', answer: ['L'] } });
    workers[1].onmessage?.({ data: { type: 'answer', answer: ['U'] } });
    assert.deepEqual(await next, ['U']);
});
