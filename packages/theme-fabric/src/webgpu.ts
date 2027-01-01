import type {
    CubeGeometryOptions,
    CubeLayoutOptions,
    CubeSkinOptions,
    ModelPlugin,
    ThemeDefinition,
} from '@arcanumcube/arcanumcube/plugin';
import type { WebGPUModelBuilder } from '@arcanumcube/arcanumcube/webgpu';
import { fabricDynamics } from './deformation.js';
import { type MeshPart, defaultMesh } from '@arcanumcube/arcanumcube/model';
import { FACES, getFaceNormal } from '@arcanumcube/core';
import { scale } from '@arcanumcube/arcanumcube/pose';
import { clothCoordinates, clothPixels } from './cloth.js';
import { createFabricMeshes, createStitches } from './geometry.js';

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

export function fabricTheme(options: FabricThemeOptions = {}) {
    return createTheme(options);
}
export function createTheme(
    {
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
    }: FabricThemeOptions,
    three?: (options: Required<Omit<FabricThemeOptions, 'layout' | 'geometry' | 'skin'>>) => ModelPlugin,
): ThemeDefinition & { readonly id: 'fabric' } {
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

    const model: ModelPlugin = {
        kind: 'model',
        id: 'fabric',
        apiVersion: 1,
        format: 'webgpu',
        prepare(context): WebGPUModelBuilder {
            context.signal.throwIfAborted();
            const meshes = createFabricMeshes(context.dimensions, puffiness);
            const { patchSize, radius, thickness, bevel, bend } = meshes;
            const stitches = stitching ? createStitches(patchSize, radius, thickness, bevel, bend) : undefined;
            const bodySize = context.dimensions?.body?.size ?? 0.99;
            const cloth = clothPixels(weaveStrength, 40, context.skin?.bodyColor ?? 0xede8de);
            const patch = clothPixels(weaveStrength, Math.round((40 * meshes.patchSize) / bodySize));
            const make = defaultMesh(
                {
                    ...context,
                    geometry: {
                        kind: 'geometry',
                        id: 'fabric',
                        apiVersion: 1,
                        piece: () => meshes.body,
                        sticker: () => meshes.sticker,
                    },
                },
                true,
            );
            const dynamics = fabricDynamics(bodySize, { softness, wrinkleStrength, recoveryMs });
            const thread = {
                tint: stitchColor,
                albedo: { width: 1, height: 1, pixels: new Uint8Array([255, 255, 255, 255]) },
            };
            return {
                continuous: true,
                build(snapshot) {
                    const parts: MeshPart[] = [];
                    function bind(part: MeshPart) {
                        const rest = part.mesh;
                        const mesh = { ...rest, positions: rest.positions.slice(), normals: rest.normals.slice() };
                        const surface = { ...part, mesh, revision: 0 };
                        if (!part.hiddenFromPicking || rest === stitches)
                            dynamics.bind(
                                part.pieceId,
                                part.localMatrix,
                                rest,
                                mesh.positions,
                                mesh.normals,
                                () => surface.revision++,
                            );
                        parts.push(surface);
                    }
                    for (const part of make(snapshot)) {
                        if (part.color !== undefined)
                            part.localMatrix.set(scale(getFaceNormal(FACES[part.color]), meshes.offset), 12);
                        const sticker = part.color !== undefined;
                        const custom =
                            part.color === undefined
                                ? context.skin?.bodyTexture
                                : context.skin?.stickerTextures?.[part.color];
                        const uv = part.mesh.uv!.slice();
                        for (let i = 1; i < uv.length; i += 2) uv[i] = 1 - uv[i];
                        const key = part.pieceId * 12 + (part.color === undefined ? 0 : 6 + part.color);
                        bind({
                            ...part,
                            mesh: custom
                                ? part.mesh
                                : { ...part.mesh, uv1: clothCoordinates(uv, key, sticker ? 1 : 6) },
                            material: custom
                                ? undefined
                                : { albedo: sticker ? patch : cloth, tint: sticker ? undefined : 0xffffff },
                        });
                        if (sticker && stitches)
                            bind({ ...part, mesh: stitches, material: thread, hiddenFromPicking: true });
                    }
                    return parts;
                },
                update(_, frame) {
                    dynamics.update(frame);
                },
                dispose() {},
            };
        },
    };
    const extra = three?.({ softness, recoveryMs, puffiness, wrinkleStrength, stitching, stitchColor, weaveStrength });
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
                models: extra ? [extra, model] : [model],
            };
        },
    };
}
