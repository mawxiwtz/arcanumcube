import type { ModelPlugin, ThemeDefinition } from '@arcanumcube/arcanumcube/plugin';
import type { GelatinousCubeOptions, resolveOptions } from './options.js';
export function definition(
    options: GelatinousCubeOptions,
    settings: ReturnType<typeof resolveOptions>,
    model: ModelPlugin,
): ThemeDefinition & { readonly id: 'gelatinous-cube' } {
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
