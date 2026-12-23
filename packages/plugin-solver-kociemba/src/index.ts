import type { SolverPlugin } from '@arcanumcube/arcanumcube/plugin';
import runtimeUrl from './runtime.ts?worker&url';
export { solve } from './solver.js';
export type { SolverOptions, SolverProgress } from './solver.js';

export function kociembaSolver({ moduleUrl = runtimeUrl }: { moduleUrl?: string | URL } = {}) {
    return { kind: 'solver', apiVersion: 1, id: 'kociemba', moduleUrl } satisfies SolverPlugin;
}
