import { FACES, getFaceNormal, type Color, type CubeSnapshot, type Vector } from '@arcanumcube/core';
import type { MeshData } from './geometry.js';
import type { ModelContext, ModelPlugin } from './plugin.js';
import { axes, between, compose, dot, scale, transform, type Matrix } from './pose.js';
import { squareShape } from './square-shape.js';

export interface MeshTexture {
    readonly linear?: boolean;
    readonly width: number;
    readonly height: number;
    readonly pixels: Uint8Array<ArrayBuffer>;
}
export interface MeshPart {
    /** Optional per-part albedo with alpha cutout, and linear height/roughness channels. */
    readonly material?: {
        body?: boolean;
        unlit?: number;
        tint?: number;
        albedo?: MeshTexture;
        surface?: MeshTexture;
        bumpScale?: number;
        alphaTest?: number;
    };

    readonly pieceId: number;
    readonly color?: Color;
    readonly mesh: MeshData;
    readonly localMatrix: Float32Array;
    readonly hiddenFromPicking?: boolean;
    /** Interaction proxy excluded from the draw batches. */
    readonly pickOnly?: boolean;
    /** Increment after editing positions, normals or vertex colours in place. */
    readonly revision?: number;
    readonly visible?: boolean;
    readonly vertexColors?: Float32Array;
    readonly finish?: {
        grain?: number;
        stitch?: number;
        wrinkle?: number;
        depth: number;
        recoveryMs: number;
    };
}
export type MeshModel = readonly MeshPart[];
export function meshModel(
    id: string,
    create: (context: ModelContext) => (snapshot: CubeSnapshot) => MeshModel,
): ModelPlugin<MeshModel> {
    return {
        kind: 'model',
        apiVersion: 1,
        id,
        format: 'mesh',
        prepare(context) {
            context.signal.throwIfAborted();
            return { build: create(context), dispose() {} };
        },
    };
}
export function extent(mesh: MeshData, direction: Vector, matrix?: Matrix) {
    let max = -Infinity;
    const v = mesh.positions;
    for (let i = 0; i < v.length; i += 3) {
        const p: Vector = [v[i], v[i + 1], v[i + 2]];
        max = Math.max(max, dot(direction, matrix ? transform(matrix, p) : p));
    }
    return max;
}
export function defaultMesh({ geometry, dimensions }: ModelContext, showAxis = false) {
    return (snapshot: CubeSnapshot) => {
        const parts: MeshPart[] = [];
        const plates = FACES.map(
            (_, i) => geometry?.sticker(i as Color, dimensions) ?? squareShape.sticker(i as Color, dimensions),
        );
        for (const piece of snapshot.pieces) {
            const axis = piece.kind === 'axis';
            if (axis && !showAxis) continue;
            const mesh = geometry?.piece(piece, dimensions) ?? squareShape.piece(piece, dimensions);
            parts.push({ pieceId: piece.id, mesh, localMatrix: compose(), hiddenFromPicking: axis });
            for (const { color } of piece.stickers) {
                const n = getFaceNormal(FACES[color]);
                const plate = plates[color];
                const offset = extent(mesh, n) + extent(plate, [0, 0, -1]) + 0.0025;
                parts.push({
                    pieceId: piece.id,
                    mesh: plate,
                    color,
                    localMatrix: compose(scale(n, offset), between(axes[2], n)),
                });
            }
        }
        return parts;
    };
}
