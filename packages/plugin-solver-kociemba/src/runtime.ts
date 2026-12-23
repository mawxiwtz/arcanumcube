import type { SolverPluginModule } from '@arcanumcube/arcanumcube';
import { solve as search } from './solver.js';
import { createGpuAccelerator } from './solver-gpu.js';

const accelerator = createGpuAccelerator();
export const solve: SolverPluginModule['solve'] = (snapshot, _, onProgress, backend) =>
    search(snapshot.colors, {
        onProgress,
        accelerate: backend === 'cpu' || !globalThis.navigator?.gpu ? undefined : accelerator,
    });
