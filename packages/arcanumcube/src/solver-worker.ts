import type { SolverPluginModule, SolverProgress, SolverRequest, SolverResponse } from './solver-protocol.js';
let active: AbortController | undefined;
self.addEventListener('message', async ({ data }: MessageEvent<SolverRequest | 'abort'>) => {
    if (data === 'abort') {
        active?.abort();
        return;
    }
    const controller = (active = new AbortController());
    const send = (message: SolverResponse) => self.postMessage(message);

    try {
        const plugin = (await import(/* @vite-ignore */ data.moduleUrl)) as SolverPluginModule;
        const onProgress = (progress: SolverProgress) =>
            send({ type: 'progress', progress, cooperativeAbort: plugin.cooperativeAbort === true });
        const answer = await plugin.solve(
            data.snapshot,
            data.configuration,
            onProgress,
            data.backend,
            controller.signal,
        );
        if (!Array.isArray(answer) || answer.some((move) => typeof move !== 'string')) {
            throw new Error('The solver returned an invalid move list');
        }
        send({ type: 'answer', answer });
    } catch (error) {
        send({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    } finally {
        active = undefined;
    }
});
