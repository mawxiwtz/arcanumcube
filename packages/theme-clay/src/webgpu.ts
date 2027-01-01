import type {
    CubeGeometryOptions,
    CubeLayoutOptions,
    CubeSkinOptions,
    ModelPlugin,
    ThemeDefinition,
} from '@arcanumcube/arcanumcube/plugin';
import { clayDynamics } from './deformation.js';
import type { WebGPUModelBuilder } from '@arcanumcube/arcanumcube/webgpu';
import { defaultMesh } from '@arcanumcube/arcanumcube/model';
import { createClayMeshes } from './geometry.js';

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

export function clayTheme(options: ClayThemeOptions = {}) {
    return createTheme(options);
}
export function createTheme(
    { hardness = 0.5, recoveryMs = 1500, layout, geometry, skin, grainStrength = 0.08 }: ClayThemeOptions,
    three?: (options: Required<Omit<ClayThemeOptions, 'layout' | 'geometry' | 'skin'>>) => ModelPlugin,
): ThemeDefinition & { readonly id: 'clay' } {
    for (const [name, value, max] of [
        ['hardness', hardness, 1],
        ['recoveryMs', recoveryMs, Infinity],
        ['grainStrength', grainStrength, 1],
    ] as const) {
        if (!Number.isFinite(value) || value < 0 || value > max) throw new RangeError(`Invalid Clay ${name}: ${value}`);
    }

    const model: ModelPlugin = {
        kind: 'model',
        id: 'clay',
        format: 'webgpu',
        apiVersion: 1,
        prepare(context): WebGPUModelBuilder {
            const dynamics = clayDynamics(context.dimensions?.body?.size ?? 0.99, hardness, recoveryMs);
            const meshes = createClayMeshes(context.dimensions);
            const make = defaultMesh(
                {
                    ...context,
                    geometry: {
                        kind: 'geometry',
                        id: 'clay',
                        apiVersion: 1,
                        piece: () => meshes.body,
                        sticker: () => meshes.sticker,
                    },
                },
                true,
            );
            return {
                continuous: true,
                build(snapshot) {
                    return make(snapshot).map((part) => {
                        const mesh = {
                            ...part.mesh,
                            positions: part.mesh.positions.slice(),
                            normals: part.mesh.normals.slice(),
                        };
                        const surface = {
                            ...part,
                            mesh,
                            revision: 0,
                            finish: { grain: grainStrength, depth: 0, recoveryMs },
                        };
                        if (!part.hiddenFromPicking)
                            dynamics.bind(
                                part.pieceId,
                                part.localMatrix,
                                mesh.positions,
                                mesh.normals,
                                () => surface.revision++,
                            );
                        return surface;
                    });
                },
                update(_, frame) {
                    dynamics.update(frame);
                },
                dispose() {},
            };
        },
    };
    const extra = three?.({ hardness, recoveryMs, grainStrength });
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
                models: extra ? [extra, model] : [model],
            };
        },
    };
}
