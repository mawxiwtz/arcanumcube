import type { SolverPlugin } from '@arcanumcube/arcanumcube';
import runtimeUrl from './runtime.ts?worker&url';
import weightsUrl from '../assets/weights.bin?url&no-inline';

export interface TwistCostOptions {
    readonly moduleUrl?: string | URL;
    readonly weightsUrl?: string | URL;
    readonly maxExpanded?: number;
}

export function twistCostSolver(options: TwistCostOptions = {}): SolverPlugin {
    return {
        kind: 'solver',
        apiVersion: 1,
        id: 'twistcost',
        moduleUrl: options.moduleUrl ?? runtimeUrl,
        configuration: {
            maxExpanded: options.maxExpanded,
            weightsUrl: new URL(options.weightsUrl ?? weightsUrl, globalThis.document?.baseURI).href,
        },
    };
}
