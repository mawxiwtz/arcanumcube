import { parentPort } from 'node:worker_threads';
import { solve } from './solver.js';

parentPort!.on('message', async (colors: number[]) => {
    try {
        const answer = await solve(colors, {
            onProgress: (progress) => parentPort!.postMessage({ type: 'progress', progress }),
        });
        parentPort!.postMessage({ type: 'answer', answer });
    } catch (error) {
        parentPort!.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
});
