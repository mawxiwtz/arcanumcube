import type { ModelBuilder, ModelContext } from './plugin.js';
import type { ThreeCubeModel } from './three-model.js';

export const defaultModel = {
    kind: 'model',
    id: 'default',
    apiVersion: 1,
    format: 'three',
    async prepare(
        context: ModelContext,
        options?: { showAxis?: boolean; model?: import('./plugin.js').ModelPlugin },
    ): Promise<ModelBuilder<ThreeCubeModel>> {
        context.signal.throwIfAborted();
        const { defaultModel } = await import('./default-model.js');
        return defaultModel.prepare(context, options);
    },
} satisfies typeof import('./default-model.js').defaultModel;
