import type {
    CubeGeometryOptions,
    CubeLayoutOptions,
    CubeSkinOptions,
    ModelPlugin,
    ThemeDefinition,
} from './plugin.js';
import { defaultModel } from './lazy-default-model.js';
import { squareShape } from './square-shape.js';

const model: ModelPlugin = defaultModel;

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
            models: [model],
        }),
    } satisfies ThemeDefinition;
}
