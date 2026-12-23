import type {
    CubeGeometryOptions,
    CubeLayoutOptions,
    CubeSkinOptions,
    ModelPlugin,
    ThemeDefinition,
} from '@arcanumcube/arcanumcube/plugin';
import type { ThreeCubeModel } from '@arcanumcube/arcanumcube/view';

export interface FabricThemeOptions {
    /** Higher values produce deeper, wider dents. Ranges from 0 to 1. */
    readonly softness?: number;
    /** Time from release until a dent disappears, in milliseconds. */
    readonly recoveryMs?: number;
    readonly puffiness?: number;
    readonly wrinkleStrength?: number;
    readonly stitching?: boolean;
    /** RGB colour of the running stitches. */
    readonly stitchColor?: number;
    readonly layout?: CubeLayoutOptions;
    readonly geometry?: CubeGeometryOptions;
    readonly skin?: CubeSkinOptions;
    /** Strength of the woven texture, from 0 to 1. */
    readonly weaveStrength?: number;
}

export function fabricTheme({
    softness = 0.5,
    recoveryMs = 450,
    layout,
    puffiness = 0.65,
    wrinkleStrength = 0.4,
    stitching = true,
    stitchColor = 0x693919,
    geometry,
    skin,
    weaveStrength = 0.85,
}: FabricThemeOptions = {}): ThemeDefinition & { readonly id: 'fabric' } {
    for (const [name, value, max] of [
        ['puffiness', puffiness, 1],
        ['wrinkleStrength', wrinkleStrength, 1],
        ['softness', softness, 1],
        ['recoveryMs', recoveryMs, Infinity],
        ['weaveStrength', weaveStrength, 1],
    ] as const) {
        if (!Number.isFinite(value) || value < 0 || value > max)
            throw new RangeError(`Invalid Fabric ${name}: ${value}`);
    }

    if (!Number.isInteger(stitchColor) || stitchColor < 0 || stitchColor > 0xffffff)
        throw new RangeError(`Invalid Fabric stitchColor: ${stitchColor}`);

    const model: ModelPlugin<ThreeCubeModel> = {
        kind: 'model',
        id: 'fabric',
        apiVersion: 1,
        format: 'three',
        async prepare(context) {
            const { prepareFabricModel } = await import('./model.js');
            return prepareFabricModel(context, {
                softness,
                recoveryMs,
                puffiness,
                weaveStrength,
                stitching,
                stitchColor,
                wrinkleStrength,
            });
        },
    };
    return {
        kind: 'theme',
        id: 'fabric',
        apiVersion: 1,
        requires: ['skin', 'model'],
        prepare: () => {
            const surface = {
                roughness: skin?.roughness ?? 0.96,
                metalness: skin?.metalness ?? 0,
                envMapIntensity: 0.25,
            };
            return {
                layout: { pieceSpacing: 1, ...layout },
                dimensions: geometry,
                skin: {
                    bodyColor: 0xede8de,
                    stickerColors: [0xfffef9, 0x65c69a, 0xed626b, 0xffda59, 0x659fe5, 0xff995c],
                    ...skin,
                    body: { ...surface, ...skin?.body },
                    sticker: { ...surface, ...skin?.sticker },
                },
                models: [model],
            };
        },
    };
}
