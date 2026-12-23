import type { ThemeDefinition } from '@arcanumcube/arcanumcube/plugin';
import { createEarthModel } from './model.js';
import { settings, palette, type EarthThemeOptions } from './settings.js';
export type { EarthThemeOptions } from './settings.js';

export function earthTheme(options: EarthThemeOptions = {}): ThemeDefinition & { readonly id: 'earth' } {
    const config = settings(options);
    return {
        kind: 'theme',
        id: 'earth',
        apiVersion: 1,
        requires: ['skin', 'model'],
        prepare: () => ({
            layout: { pieceSpacing: config.spacing },
            dimensions: options.geometry,
            skin: { bodyColor: 0x82442e, stickerColors: palette, ...options.skin },
            models: [createEarthModel(config)],
        }),
    };
}
