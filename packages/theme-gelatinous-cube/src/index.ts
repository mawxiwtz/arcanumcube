import type { ModelPlugin, ThemeDefinition } from '@arcanumcube/arcanumcube/plugin';
import type { ThreeCubeModel } from '@arcanumcube/arcanumcube/view';
import { resolveOptions } from './options.js';
import type { GelatinousCubeOptions } from './options.js';

export type { GelatinousCubeOptions, GelInteraction, GelPhysics } from './options.js';

export function gelatinousCubeTheme(
    options: GelatinousCubeOptions = {},
): ThemeDefinition & { readonly id: 'gelatinous-cube' } {
    const settings = resolveOptions(options);
    const model: ModelPlugin<ThreeCubeModel> = {
        kind: 'model',
        id: 'gelatinous-cube',
        apiVersion: 1,
        format: 'three',
        async prepare({ skin, dimensions, signal, features }) {
            signal.throwIfAborted();
            const { createGelatinousModel, loadSurfaceEnvironment } = await import('./model.js');
            const gpu = features?.includes('compute')
                ? await Promise.all([import('./solver.js'), import('./gpu-material.js')]).then(
                      ([{ createSolver }, { createGelMaterial }]) => ({ createSolver, createGelMaterial }),
                  )
                : undefined;
            signal.throwIfAborted();
            const environment =
                skin?.body?.envMapUrl || skin?.sticker?.envMapUrl
                    ? await loadSurfaceEnvironment(signal, skin?.body?.envMapUrl, skin?.sticker?.envMapUrl)
                    : undefined;
            try {
                signal.throwIfAborted();
                return createGelatinousModel(settings, skin, dimensions, signal, gpu, environment);
            } catch (error) {
                environment?.dispose();
                throw error;
            }
        },
    };
    return {
        kind: 'theme',
        id: 'gelatinous-cube',
        apiVersion: 1,
        requires: ['model'],
        prepare: () => ({
            layout: options.layout,
            dimensions: options.geometry,
            models: [model],
            skin: {
                bodyColor: settings.material.color,
                ...options.skin,
                body: {
                    opacity: settings.material.opacity,
                    roughness: settings.material.roughness,
                    ...options.skin?.body,
                },
                sticker: {
                    opacity: settings.material.stickerOpacity,
                    roughness: settings.material.roughness,
                    ...options.skin?.sticker,
                },
            },
        }),
    };
}
