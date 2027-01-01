import { getFaceNormal, type Color, type CubeSnapshot, type Face, type Vector } from '@arcanumcube/core';
import { add, cross, dot, inverseAffine, multiply, scale, transform, unit, CubePose, type Matrix } from './pose.js';
import type { MeshModel, MeshPart } from './model.js';
import type { MeshData } from './geometry.js';

export const reflectionEnvironmentUrl = 'arcanumcube:reflection';
export interface Ray {
    origin: Vector;
    direction: Vector;
}
export interface CubeBounds {
    min: Vector;
    max: Vector;
}
export interface CubeHit {
    pieceId: number;
    face: Face;
    color?: Color;
    position: Vector;
    distance: number;
    point: Vector;
    localPoint: Vector;
    piecePoint: Vector;
    normal: Vector;
    pieceNormal: Vector;
    intersection?: MeshPart | true;
}
export interface CubeView {
    readonly pieceSpacing: number;
    readonly canvas?: HTMLCanvasElement;
    readonly pieceMatrices: Float32Array;
    getBounds(): CubeBounds;
    getPieceMatrix(id: number, target: Float32Array): boolean;
    getWorldMatrix(target: Float32Array): Float32Array;
    getPieceWorldMatrix(id: number, target: Float32Array): boolean;
    pick(ray: Ray): CubeHit | undefined;
}
function localRay(ray: Ray, m: Matrix): Ray {
    return { origin: transform(m, ray.origin), direction: transform(m, ray.direction, 0) };
}
function vertex(mesh: MeshData, i: number): Vector {
    const v = mesh.positions;
    return [v[3 * i], v[3 * i + 1], v[3 * i + 2]];
}
export function boundsFor(parts: MeshModel, pose?: CubePose): CubeBounds {
    const min: [number, number, number] = [Infinity, Infinity, Infinity],
        max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (const part of parts) {
        if (part.hiddenFromPicking) continue;
        const m = pose ? multiply(pose.matrix(part.pieceId), part.localMatrix) : part.localMatrix;
        for (let i = 0; i < part.mesh.positions.length / 3; i++) {
            const p = transform(m, vertex(part.mesh, i));
            for (let j = 0; j < 3; j++) {
                min[j] = Math.min(min[j], p[j]);
                max[j] = Math.max(max[j], p[j]);
            }
        }
    }
    return { min, max };
}
function box(ray: Ray, bounds: CubeBounds) {
    let near = -Infinity,
        far = Infinity;
    for (let i = 0; i < 3; i++) {
        const d = ray.direction[i],
            a = bounds.min[i] - ray.origin[i],
            b = bounds.max[i] - ray.origin[i];
        if (!d) {
            if (a > 0 || b < 0) return;
            continue;
        }
        near = Math.max(near, Math.min(a / d, b / d));
        far = Math.min(far, Math.max(a / d, b / d));
    }
    if (near <= far && far >= 0) return near >= 0 ? near : far;
}
function sub(a: Vector, b: Vector) {
    return add(a, scale(b, -1));
}
function normalTransform(inverse: Matrix, v: Vector) {
    const component = (i: number) => dot([inverse[i], inverse[i + 1], inverse[i + 2]], v);
    return unit([component(0), component(4), component(8)]);
}
/** Ray parameters stay in world units through affine transforms, even with nonuniform scale. */
export function createPicker(model: MeshModel, pose: CubePose) {
    const bounds = boundsFor(model, pose);
    const parts = model
        .filter((p) => !p.hiddenFromPicking)
        .map((part) => ({ part, revision: part.revision, bounds: boundsFor([part]) }));
    function pick(input: Ray, world: Matrix, snapshot: CubeSnapshot): CubeHit | undefined {
        const inverse = inverseAffine(world);
        if (!inverse || !Math.hypot(...input.direction)) return;
        const ray = localRay({ origin: input.origin, direction: unit(input.direction) }, inverse);
        let distance = Infinity,
            hit: MeshPart | undefined,
            surface: Vector | undefined;
        for (const item of parts) {
            const part = item.part;
            if (item.revision !== part.revision) {
                item.bounds = boundsFor([part]);
                item.revision = part.revision;
            }
            const inv = inverseAffine(pose.matrix(part.pieceId));
            if (!inv) continue;
            const pieceRay = localRay(ray, inv);
            if (box(pieceRay, item.bounds) === undefined) continue;
            const toMesh = inverseAffine(multiply(pose.matrix(part.pieceId), part.localMatrix));
            if (!toMesh) continue;
            const { origin, direction } = localRay(ray, toMesh);
            const { mesh } = part,
                idx = mesh.indices;
            for (let i = 0; i < idx.length; i += 3) {
                const a = vertex(mesh, idx[i]),
                    u = sub(vertex(mesh, idx[i + 1]), a),
                    v = sub(vertex(mesh, idx[i + 2]), a);
                const p = cross(direction, v),
                    det = dot(u, p);
                if (det < 1e-10) continue;
                const offset = sub(origin, a),
                    s = dot(offset, p) / det;
                if (s < 0 || s > 1) continue;
                const q = cross(offset, u),
                    t = dot(direction, q) / det;
                if (t < 0 || s + t > 1) continue;
                const d = dot(v, q) / det;
                if (d >= 0 && d < distance) {
                    distance = d;
                    hit = part;
                    surface = normalTransform(toMesh, cross(u, v));
                }
            }
        }
        if (!hit) distance = box(ray, bounds) ?? Infinity;
        if (!Number.isFinite(distance)) return;
        const localPoint = add(ray.origin, scale(ray.direction, distance));
        const piece = snapshot.pieces.find((p) =>
            hit
                ? p.id === hit.pieceId
                : p.position.every(
                      (x, i) => x === Math.max(-1, Math.min(1, Math.round(localPoint[i] / pose.pieceSpacing))),
                  ),
        );
        if (!piece?.stickers.length) return;
        function score(face: Face) {
            const n = getFaceNormal(face);
            if (surface) return dot(n, surface);
            return dot(n, localPoint) - Math.max(dot(n, bounds.min), dot(n, bounds.max));
        }
        const { face } =
            piece.stickers.find((s) => s.color === hit?.color) ??
            piece.stickers.reduce((a, b) => (score(a.face) > score(b.face) ? a : b));
        const normal = getFaceNormal(face),
            matrix = pose.matrix(piece.id),
            inv = inverseAffine(matrix);
        if (!inv) return;
        return {
            pieceId: piece.id,
            face,
            color: hit?.color,
            position: piece.position,
            distance,
            localPoint,
            point: transform(world, localPoint),
            normal,
            pieceNormal: normalTransform(matrix, normal),
            piecePoint: transform(inv, localPoint),
            intersection: hit,
        };
    }
    return { bounds, pick };
}
