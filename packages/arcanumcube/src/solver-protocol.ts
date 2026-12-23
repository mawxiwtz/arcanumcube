import type { CubeSnapshot, Twist } from '@arcanumcube/core';
import type { SolverPlugin } from './plugin.js';
export interface SolverProgress {
    readonly phase: 'preparing' | 'searching';
    readonly depth?: number;
    readonly stage?: 'phase-one' | 'phase-two' | 'verification' | 'model';
    /** Estimated fraction based on the observed model scores. */
    readonly estimate?: number;
    readonly expanded?: number;
    readonly backend?: 'cpu' | 'webgpu';
}

export interface SolveOptions {
    readonly solver?: SolverPlugin;
    readonly signal?: AbortSignal;
    readonly backend?: 'auto' | 'cpu';
    readonly onProgress?: (progress: SolverProgress) => void;
}

export interface SolverPluginModule {
    readonly cooperativeAbort?: boolean;
    solve(
        snapshot: CubeSnapshot,
        configuration: unknown,
        onProgress: (progress: SolverProgress) => void,
        backend: 'auto' | 'cpu',
        signal?: AbortSignal,
    ): readonly Twist[] | Promise<readonly Twist[]>;
}

export interface SolverRequest {
    readonly snapshot: CubeSnapshot;
    readonly moduleUrl: string;
    readonly configuration?: unknown;
    readonly backend: 'auto' | 'cpu';
}

export type SolverResponse =
    | { readonly type: 'progress'; readonly progress: SolverProgress; readonly cooperativeAbort?: boolean }
    | { readonly type: 'answer'; readonly answer: readonly Twist[] }
    | { readonly type: 'error'; readonly message: string };
