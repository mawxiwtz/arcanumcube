import { Worker } from 'node:worker_threads';
import type { Twist } from '@arcanumcube/core';
import type { SolverProgress } from './solver.js';

export interface NodeSolveOptions {
    readonly signal?: AbortSignal;
    readonly onProgress?: (progress: SolverProgress) => void;
}

type WorkerMessage =
    | { type: 'progress'; progress: SolverProgress }
    | { type: 'answer'; answer: Twist[] }
    | { type: 'error'; message: string };

let idleWorker: Worker | undefined;

export async function solve(colors: ArrayLike<number>, options: NodeSolveOptions = {}): Promise<Twist[]> {
    options.signal?.throwIfAborted();
    const input = Array.from(colors);
    const workerPath = new URL(/* @vite-ignore */ './solver-node-worker.mjs', import.meta.url);
    const worker = idleWorker ?? new Worker(workerPath, { execArgv: [] });
    idleWorker = undefined;
    worker.ref();
    return new Promise((resolve, reject) => {
        const cleanup = () => {
            options.signal?.removeEventListener('abort', abort);
            worker.off('message', receive);
            worker.off('error', fail);
            worker.off('exit', exit);
        };
        const fail = (error: unknown) => {
            cleanup();
            void worker.terminate();
            reject(error);
        };
        const abort = () => fail(options.signal?.reason);
        const exit = (code: number) => fail(new Error(`Solver Worker exited with code ${code}`));
        const receive = (message: WorkerMessage) => {
            if (message.type === 'progress') {
                try {
                    options.onProgress?.(message.progress);
                } catch (error) {
                    fail(error);
                }
                return;
            }
            if (message.type === 'error') {
                fail(new Error(message.message));
                return;
            }
            cleanup();
            if (idleWorker) void worker.terminate();
            else {
                idleWorker = worker;
                worker.unref();
            }
            resolve(message.answer);
        };
        worker.on('message', receive);
        worker.once('error', fail);
        worker.once('exit', exit);
        options.signal?.addEventListener('abort', abort, { once: true });
        worker.postMessage(input);
    });
}
