import type { Color, Piece } from '@arcanumcube/core';
import { defaultBodySize, defaultStickerSize, defaultStickerThickness } from './appearance-options.js';
import type { CubeGeometryOptions } from './appearance-options.js';
import type { GeometryPlugin } from './plugin.js';
import type { MeshData } from './geometry.js';
import { createSquareMesh } from './geometry/square.js';

const fallback = {};
const cache = new WeakMap<CubeGeometryOptions, { body?: MeshData; sticker?: MeshData }>();

function forDimensions(options: CubeGeometryOptions) {
    let meshes = cache.get(options);
    if (!meshes) {
        meshes = {};
        cache.set(options, meshes);
    }
    return meshes;
}

export const squareShape = {
    kind: 'geometry',
    id: 'square',
    apiVersion: 1,
    piece(_?: Piece, options: CubeGeometryOptions = fallback) {
        const size = options.body?.size ?? defaultBodySize;
        return (forDimensions(options).body ??= createSquareMesh({
            size,
            thickness: size,
            bevelRadius: options.body?.bevelRadius,
        }));
    },
    sticker(_?: Color, options: CubeGeometryOptions = fallback) {
        const size = options.sticker?.size ?? defaultStickerSize;
        return (forDimensions(options).sticker ??= createSquareMesh({
            ...options.sticker,
            size,

            cornerRadius: options.sticker?.cornerRadius ?? size * (0.05806 / 0.8655),
            cornerSegments: 5,
            thickness: options.sticker?.thickness ?? defaultStickerThickness,
        }));
    },
} satisfies GeometryPlugin;
