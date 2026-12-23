import type { Color } from '@arcanumcube/core';
import type {
    CubeGeometryOptions,
    CubeLayoutOptions,
    CubeSkinOptions,
    ModelPlugin,
    ThemeDefinition,
} from '@arcanumcube/arcanumcube/plugin';
import type { ThreeCubeModel } from '@arcanumcube/arcanumcube/view';

export interface ArtifactMaps {
    readonly bumpUrl?: string;
    readonly maskUrl?: string;
}

export interface ArtifactThemeOptions {
    readonly layout?: CubeLayoutOptions;
    readonly geometry?: Pick<CubeGeometryOptions, 'body'> & {
        readonly sticker?: Pick<NonNullable<CubeGeometryOptions['sticker']>, 'size'>;
    };
    readonly skin?: Omit<CubeSkinOptions, 'stickerTextures'>;
    readonly bodyMapUrl?: string;
    readonly bodyRoughnessMapUrl?: string;
    /** Grayscale height image for the metal surface. */
    readonly bodyBumpMapUrl?: string;
    readonly bodyBumpScale?: number;
    readonly patternColor?: number;
    readonly patternMap?: ArtifactMaps;
    readonly patternBumpScale?: number;
    /** Keys follow the common U, F, R, D, B, L sticker palette (0–5). */
    readonly runeMaps?: Readonly<Partial<Record<Color, ArtifactMaps>>>;
    readonly runeBumpScale?: number;
    /** Ratio of the central sphere diameter to the body edge length. */
    readonly axisScale?: number;
}

export function artifactTheme({
    layout,
    geometry,
    skin,
    bodyMapUrl,
    bodyRoughnessMapUrl,
    bodyBumpMapUrl,
    bodyBumpScale = 0.35,
    patternColor = 0xd4af37,
    patternMap,
    patternBumpScale = 0.018,
    runeMaps,
    runeBumpScale = 0.042,
    axisScale = 0.9,
}: ArtifactThemeOptions = {}): ThemeDefinition & { readonly id: 'artifact' } {
    for (const [name, value, max] of [
        ['bodyBumpScale', bodyBumpScale, Infinity],
        ['patternColor', patternColor, 0xffffff],
        ['patternBumpScale', patternBumpScale, Infinity],
        ['runeBumpScale', runeBumpScale, Infinity],
        ['axisScale', axisScale, Infinity],
    ] as const) {
        if (!Number.isFinite(value) || value < 0 || value > max)
            throw new RangeError(`Invalid Artifact ${name}: ${value}`);
    }
    if (axisScale === 0) throw new RangeError('Invalid Artifact axisScale: 0');
    if (!Number.isInteger(patternColor)) throw new RangeError(`Invalid Artifact patternColor: ${patternColor}`);

    const model: ModelPlugin<ThreeCubeModel> = {
        kind: 'model',
        id: 'artifact',
        apiVersion: 1,
        format: 'three',
        async prepare(context) {
            const { prepareArtifactModel } = await import('./model.js');
            return prepareArtifactModel(context, {
                bodyMapUrl,
                bodyRoughnessMapUrl,
                bodyBumpMapUrl,
                bodyBumpScale,
                patternColor,
                patternMap,
                patternBumpScale,
                runeMaps,
                runeBumpScale,
                axisScale,
            });
        },
    };
    return {
        kind: 'theme',
        id: 'artifact',
        apiVersion: 1,
        requires: ['skin', 'model'],
        prepare: () => ({
            layout,
            dimensions: geometry,
            skin: {
                bodyColor: 0x000000,
                ...skin,
                body: {
                    metalness: skin?.metalness ?? 0.88,
                    roughness: skin?.roughness ?? 0.56,
                    envMapIntensity: 1.2,
                    ...skin?.body,
                },
                sticker: {
                    metalness: skin?.metalness ?? 0.72,
                    roughness: skin?.roughness ?? 0.32,
                    envMapIntensity: 1.2,
                    ...skin?.sticker,
                },
            },
            models: [model],
        }),
    };
}
