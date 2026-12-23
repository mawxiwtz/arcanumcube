import type { SolverPluginModule } from '@arcanumcube/arcanumcube';
import { createCpuPredictor } from './cpu.js';
import { createGpuPredictor } from './gpu.js';
import { decodeWeights, stickerCount } from './model.js';
import type { Model, Predictor } from './model.js';
import { search } from './search.js';

const capacity = 100;
type Gpu = Awaited<ReturnType<typeof createGpuPredictor>>;
let cached:
    | {
          url: string;
          model: Promise<Model>;
          gpu?: Promise<Gpu | undefined>;
          cpu?: Predictor;
      }
    | undefined;

function getModel(url: string) {
    if (cached?.url === url) return cached;
    const previous = cached;
    void previous?.gpu?.then((gpu) => gpu?.dispose());
    const model = fetch(url).then(async (response) => {
        if (!response.ok) throw new Error(`Could not load TwistCost weights (HTTP ${response.status})`);
        return decodeWeights(new Uint8Array(await response.arrayBuffer()));
    });
    const current = { url, model };
    cached = current;
    void model.catch(() => {
        if (cached === current) cached = undefined;
    });
    return cached;
}

export const cooperativeAbort = true;
export const solve: SolverPluginModule['solve'] = async (snapshot, configuration, onProgress, backend, signal) => {
    signal?.throwIfAborted();
    const options = configuration as { weightsUrl?: unknown; maxExpanded?: number } | undefined;
    let session: ReturnType<typeof getModel> | undefined;
    let gpu: Gpu | undefined;
    const predict: Predictor = async (states) => {
        if (!session) {
            const url = options?.weightsUrl;
            if (typeof url !== 'string') throw new Error('TwistCost requires a weights URL');
            onProgress({ phase: 'preparing', stage: 'model' });
            session = getModel(url);
            const model = await session.model;
            signal?.throwIfAborted();
            if (backend === 'auto') {
                gpu = await (session.gpu ??= createGpuPredictor(model, capacity).catch(() => undefined));
                if (!gpu) session.gpu = undefined;
            }
        }
        signal?.throwIfAborted();
        const scores = new Float32Array(states.length / stickerCount);
        if (gpu) {
            try {
                const split = capacity * stickerCount;
                const first = gpu.predict(states.subarray(0, split));
                const second = states.length > split ? gpu.predict(states.subarray(split)) : undefined;
                const [a, b] = await Promise.all([first, second]);
                scores.set(a);
                if (b) scores.set(b, capacity);
                if (scores.every(Number.isFinite)) return scores;
            } catch {
                // Retry both batches before resuming the generator.
            }
            gpu.dispose();
            session.gpu = undefined;
            gpu = undefined;
        }
        const cpu = (session.cpu ??= createCpuPredictor(await session.model));
        for (let i = 0; i < scores.length; i += 4) {
            if (i) {
                if (typeof scheduler !== 'undefined' && typeof scheduler.yield === 'function') await scheduler.yield();
                else await new Promise<void>((resolve) => setTimeout(resolve, 0));
            }
            signal?.throwIfAborted();
            scores.set(await cpu(states.subarray(i * stickerCount, (i + 4) * stickerCount)), i);
        }
        return scores;
    };
    return search(
        Uint8Array.from(snapshot.colors),
        predict,
        ({ minimum, maximum, expanded }) => {
            onProgress({
                phase: 'searching',
                stage: 'model',
                estimate: Math.max(0, Math.min(1 - minimum / maximum, 0.999)),
                expanded,
                backend: gpu ? 'webgpu' : 'cpu',
            });
        },
        2 * capacity,
        options?.maxExpanded,
    );
};
