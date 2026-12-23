import type {
    CubeGeometryOptions,
    CubeLayoutOptions,
    CubeSkinOptions,
    ThemeDefinition,
} from '@arcanumcube/arcanumcube/plugin';
import { createRealModel, realSkin } from './model.js';

export interface RealThemeOptions {
    readonly geometry?: CubeGeometryOptions;
    readonly layout?: CubeLayoutOptions;
    readonly skin?: Omit<CubeSkinOptions, 'bodyTexture' | 'stickerTextures'>;
}

export function realTheme({ geometry, layout, skin }: RealThemeOptions = {}): ThemeDefinition & {
    readonly id: 'real';
} {
    return {
        kind: 'theme',
        id: 'real',
        apiVersion: 1,
        requires: ['skin', 'model'],
        prepare: () => ({ layout, dimensions: geometry, skin: { ...realSkin, ...skin }, models: [createRealModel()] }),
    };
}
