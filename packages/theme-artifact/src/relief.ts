import { Vector3 } from 'three';
import type { Quaternion, Texture } from 'three';
import { FACES, getFaceNormal, getStickerIndex } from '@arcanumcube/core';
import type { Face, Piece, Vector } from '@arcanumcube/core';
import {
    createPlaneMesh,
    createRoundedBoxMesh,
    createMeshIndices,
    computeMeshNormals,
    type MeshData,
} from '@arcanumcube/arcanumcube/geometry';
import { heightPixels } from './textures.js';

const shellSegments = 24;
const faceAxes = [
    [0, 1, 2, -1, 1, 1],
    [0, -1, 2, 1, 1, 1],
    [1, 1, 0, 1, 2, -1],
    [1, -1, 0, 1, 2, 1],
    [2, 1, 0, 1, 1, 1],
    [2, -1, 0, -1, 1, 1],
] as const;

const shellFaces = ['R', 'L', 'U', 'D', 'F', 'B'] as const satisfies readonly Face[];
const shellFaceVertices = (shellSegments + 1) ** 2;

function mapMetalFace(target: Float32Array, uv: Float32Array, home: Vector, face: Face, first: number, end: number) {
    const normal = getFaceNormal(face);
    const axis = normal.findIndex((component) => component !== 0);
    const sign = normal[axis];
    // An inward face reuses the opposite sticker's patch. With no sticker on
    // either side, both sides use the positive face projected from home.
    const sourceSign = home[axis] || 1;
    const sourceFace = sourceSign === sign ? face : shellFaces[shellFaces.indexOf(face) ^ 1];
    const sourcePosition: [number, number, number] = [...home];
    sourcePosition[axis] = sourceSign;
    const index = getStickerIndex(sourcePosition, sourceFace);
    const tile = Math.floor(index / 9);
    const column = (tile % 3) * 3 + (index % 3);
    const row = Math.floor(tile / 3) * 3 + Math.floor((index % 9) / 3);
    for (let i = first; i < end; i++) {
        target[i * 2] = (column + uv[2 * i]) / 9;
        target[i * 2 + 1] = (row + uv[2 * i + 1]) / 6;
    }
}

export function metalAtlasUV(uv: Float32Array, home: Vector, face?: Face) {
    const target = new Float32Array(uv.length);
    if (face) {
        mapMetalFace(target, uv, home, face, 0, uv.length / 2);
    } else {
        shellFaces.forEach((side, index) =>
            mapMetalFace(target, uv, home, side, index * shellFaceVertices, (index + 1) * shellFaceVertices),
        );
    }
    return target;
}

export function createShell(size: number, bevelRadius: number, useAtlas: boolean) {
    const mesh = createRoundedBoxMesh({
        width: size,
        height: size,
        depth: size,
        radius: bevelRadius,
        grid: [shellSegments, shellSegments, shellSegments],
        uv: true,
    });
    const inset = Math.max(2, Math.ceil((shellSegments * bevelRadius) / size));
    const opening = inset < shellSegments / 2 ? size * (1 - (2 * inset) / shellSegments) : 0;
    const indices = mesh.indices;

    return {
        opening,
        piece(piece: Piece): MeshData {
            const uv1 = useAtlas ? metalAtlasUV(mesh.uv!, piece.home) : undefined;
            if (!opening) return useAtlas ? { ...mesh, uv1 } : mesh;
            const normals = piece.stickers.map(({ color }) => getFaceNormal(FACES[color]));
            const openFaces = faceAxes.map(([axis, sign]) => normals.some((normal) => normal[axis] === sign));
            const indicesPerFace = shellSegments ** 2 * 6;
            return {
                ...mesh,
                uv1,
                indices: indices.filter((_, index) => {
                    if (!openFaces[Math.floor(index / indicesPerFace)]) return true;
                    const cell = Math.floor((index % indicesPerFace) / 6);
                    const x = cell % shellSegments;
                    const y = Math.floor(cell / shellSegments);
                    return Math.min(x, y, shellSegments - 1 - x, shellSegments - 1 - y) < inset;
                }),
            };
        },
    };
}

// Split the center triangles around the rune. Adjacent triangles reuse the
// same edge midpoints so the transition to the decorative border stays closed.
function refineRune(geometry: MeshData, faceSize: number) {
    const positions = Array.from(geometry.positions);
    const indices = Array.from(geometry.indices);
    const midpoints = new Map<number, number>();
    const vertexCount = positions.length / 3;
    const key = (a: number, b: number) => Math.min(a, b) * vertexCount + Math.max(a, b);
    const addMidpoint = (a: number, b: number) => {
        const edge = key(a, b);
        if (midpoints.has(edge)) return;
        midpoints.set(edge, positions.length / 3);
        positions.push((positions[a * 3] + positions[b * 3]) / 2, (positions[a * 3 + 1] + positions[b * 3 + 1]) / 2, 0);
    };
    for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
        const insideRune = [a, b, c].every(
            (index) => Math.max(Math.abs(positions[index * 3]), Math.abs(positions[index * 3 + 1])) <= faceSize * 0.26,
        );
        if (!insideRune) continue;
        addMidpoint(a, b);
        addMidpoint(b, c);
        addMidpoint(c, a);
    }
    const refined: number[] = [];
    for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
        const ab = midpoints.get(key(a, b));
        const bc = midpoints.get(key(b, c));
        const ca = midpoints.get(key(c, a));
        if (ab === undefined && bc === undefined && ca === undefined) {
            refined.push(a, b, c);
        } else if (ab !== undefined && bc !== undefined && ca !== undefined) {
            refined.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
        } else {
            const boundary = [a, ab, b, bc, c, ca].filter((vertex) => vertex !== undefined);
            const center = positions.length / 3;
            positions.push(
                (positions[a * 3] + positions[b * 3] + positions[c * 3]) / 3,
                (positions[a * 3 + 1] + positions[b * 3 + 1] + positions[c * 3 + 1]) / 3,
                0,
            );
            for (let j = 0; j < boundary.length; j++)
                refined.push(center, boundary[j], boundary[(j + 1) % boundary.length]);
        }
    }
    return { positions: Float32Array.from(positions), indices: createMeshIndices(refined) };
}

function sampleRuneHeight(pixels: ArrayLike<number>, size: number, u: number, v: number): number {
    const x = Math.max(0, Math.min(size - 1, u * size - 0.5));
    const y = Math.max(0, Math.min(size - 1, v * size - 0.5));
    const left = Math.floor(x);
    const bottom = Math.floor(y);
    const right = Math.min(size - 1, left + 1);
    const top = Math.min(size - 1, bottom + 1);
    const tx = x - left;
    const ty = y - bottom;
    const lower = pixels[(bottom * size + left) * 4] * (1 - tx) + pixels[(bottom * size + right) * 4] * tx;
    const upper = pixels[(top * size + left) * 4] * (1 - tx) + pixels[(top * size + right) * 4] * tx;
    return (lower * (1 - ty) + upper * ty) / 255;
}

export function createRelief(
    width: number,
    faceSize: number,
    bodySize: number,
    rotation: Quaternion,
    engravings: readonly { map: Texture; depth: number }[],
) {
    const plane = createPlaneMesh({ width, height: width, grid: [80, 80], uv: false });
    const { positions, indices } = refineRune(plane, faceSize);
    const uv = new Float32Array((positions.length / 3) * 2);
    const metalUV = new Float32Array(uv.length);
    const layers = engravings.map(({ map, depth }) => ({ ...heightPixels(map), depth }));

    for (let i = 0; i < positions.length / 3; i++) {
        const u = 0.5 + positions[i * 3] / faceSize;
        const v = 0.5 + positions[i * 3 + 1] / faceSize;
        uv[2 * i] = u;
        uv[2 * i + 1] = 1 - v;
        let depth = 0;
        if (u > 0 && u < 1 && v > 0 && v < 1) {
            for (const [index, layer] of layers.entries()) {
                const x = Math.min(layer.size - 1, Math.floor(u * layer.size));
                const y = Math.min(layer.size - 1, Math.floor(v * layer.size));
                const height =
                    index === 0
                        ? layer.pixels[(y * layer.size + x) * 4] / 255
                        : sampleRuneHeight(layer.pixels, layer.size, u, v);
                depth = Math.max(depth, (1 - height) * layer.depth);
            }
        }
        // Keep the outermost vertices flush with the matching opening in the shell.
        const edge = Math.min(width / 2 - Math.abs(positions[i * 3]), width / 2 - Math.abs(positions[i * 3 + 1]));
        positions[3 * i + 2] = -Math.min(depth, bodySize * 0.12) * Math.max(0, Math.min(1, edge / (width * 0.055)));
    }
    const normals = computeMeshNormals({ positions, indices });
    const normal = new Vector3(0, 0, 1).applyQuaternion(rotation);
    const axis = faceAxes.find(([axis, sign]) => normal.getComponent(axis) * sign > 0.99)!;
    const [, , uAxis, uSign, vAxis, vSign] = axis;
    const point = new Vector3();
    for (let i = 0; i < positions.length / 3; i++) {
        point.set(positions[i * 3], positions[i * 3 + 1], 0).applyQuaternion(rotation);
        metalUV[2 * i] = 0.5 + (point.getComponent(uAxis) * uSign) / bodySize;
        metalUV[2 * i + 1] = 0.5 - (point.getComponent(vAxis) * vSign) / bodySize;
    }
    return { plated: { positions, indices, normals, uv }, metal: { positions, indices, normals, uv: metalUV } };
}

// Retain only the triangles that can contribute visible pixels to the plating.
export function maskGeometry(source: MeshData, mask: Texture) {
    const { size, pixels } = heightPixels(mask);
    const stride = size + 1;
    const sums = new Uint32Array(stride * stride);
    for (let y = 1; y <= size; y++) {
        let occupied = 0;
        for (let x = 1; x <= size; x++) {
            occupied += Number(pixels[((y - 1) * size + x - 1) * 4 + 1] > 0);
            sums[y * stride + x] = sums[(y - 1) * stride + x] + occupied;
        }
    }
    const uv = source.uv!;
    const index = source.indices;
    // Height maps are sampled bottom-up.
    const v = (id: number) => 1 - uv[2 * id + 1];
    const visible: number[] = [];
    for (let i = 0; i < index.length; i += 3) {
        const a = index[i + 0];
        const b = index[i + 1];
        const c = index[i + 2];
        const left = Math.max(0, Math.min(size - 1, Math.floor(Math.min(uv[2 * a], uv[2 * b], uv[2 * c]) * size) - 1));
        const right = Math.max(1, Math.min(size, Math.ceil(Math.max(uv[2 * a], uv[2 * b], uv[2 * c]) * size) + 1));
        const top = Math.max(0, Math.min(size - 1, Math.floor(Math.min(v(a), v(b), v(c)) * size) - 1));
        const bottom = Math.max(1, Math.min(size, Math.ceil(Math.max(v(a), v(b), v(c)) * size) + 1));
        if (
            sums[bottom * stride + right] + sums[top * stride + left] >
            sums[bottom * stride + left] + sums[top * stride + right]
        )
            visible.push(a, b, c);
    }
    return { ...source, indices: createMeshIndices(visible) };
}
