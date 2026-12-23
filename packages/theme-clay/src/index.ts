import type {
    CubeGeometryOptions,
    CubeLayoutOptions,
    CubeSkinOptions,
    ModelPlugin,
    ThemeDefinition,
} from '@arcanumcube/arcanumcube/plugin';
import type { ThreeCubeModel } from '@arcanumcube/arcanumcube/view';

export interface ClayThemeOptions {
    /** Higher values produce shallower, smaller dents. Ranges from 0 to 1. */
    readonly hardness?: number;
    /** Time from release until a dent disappears, in milliseconds. */
    readonly recoveryMs?: number;
    readonly layout?: CubeLayoutOptions;
    readonly geometry?: CubeGeometryOptions;
    readonly skin?: CubeSkinOptions;
    /** Strength of the fine surface grain, from 0 to 1. */
    readonly grainStrength?: number;
}

export function clayTheme({
    hardness = 0.5,
    recoveryMs = 1500,
    layout,
    geometry,
    skin,
    grainStrength = 0.08,
}: ClayThemeOptions = {}): ThemeDefinition & { readonly id: 'clay' } {
    for (const [name, value, max] of [
        ['hardness', hardness, 1],
        ['recoveryMs', recoveryMs, Infinity],
        ['grainStrength', grainStrength, 1],
    ] as const) {
        if (!Number.isFinite(value) || value < 0 || value > max) throw new RangeError(`Invalid Clay ${name}: ${value}`);
    }

    const model: ModelPlugin<ThreeCubeModel> = {
        kind: 'model',
        id: 'clay',
        apiVersion: 1,
        format: 'three',
        async prepare(context) {
            const { prepareClayModel } = await import('./model.js');
            return prepareClayModel(context, { hardness, recoveryMs, grainStrength });
        },
    };
    return {
        kind: 'theme',
        id: 'clay',
        apiVersion: 1,
        requires: ['skin', 'model'],
        prepare: () => {
            const surface = {
                roughness: skin?.roughness ?? 0.88,
                metalness: skin?.metalness ?? 0,
                envMapIntensity: 0.25,
            };
            return {
                layout,
                dimensions: geometry,
                skin: {
                    bodyColor: 0xc0b0cc,
                    ...skin,
                    body: { ...surface, ...skin?.body },
                    sticker: { ...surface, ...skin?.sticker },
                },
                models: [model],
            };
        },
    };
}
