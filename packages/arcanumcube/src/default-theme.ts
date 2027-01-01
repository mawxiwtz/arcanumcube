import type { CubeGeometryOptions, CubeLayoutOptions, CubeSkinOptions, ThemeDefinition } from './plugin.js';

import { squareShape } from './square-shape.js';

export interface DefaultThemeOptions {
    readonly layout?: CubeLayoutOptions;
    readonly geometry?: CubeGeometryOptions;
    readonly skin?: CubeSkinOptions;
}

export function defaultTheme({ layout, geometry, skin }: DefaultThemeOptions = {}) {
    return {
        kind: 'theme',
        id: 'default',
        apiVersion: 1,
        prepare: () => ({
            layout,
            dimensions: geometry,
            skin,
            geometry: squareShape,
        }),
    } satisfies ThemeDefinition;
}
