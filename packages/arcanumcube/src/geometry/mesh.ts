import type { MeshData, Vector3Tuple } from './types.js';
import { createMeshIndices, validateTriangles, validateMesh } from './validation.js';

export type Vec3 = Vector3Tuple;

export type Vec2 = readonly [number, number];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function unit(v: Vec3): Vec3 {
    const length = Math.hypot(...v);
    return length ? [v[0] / length, v[1] / length, v[2] / length] : [0, 0, 0];
}
export const faceNormal = (a: Vec3, b: Vec3, c: Vec3) => cross(sub(b, a), sub(c, a));
export const vertex = (p: ArrayLike<number>, i: number): Vec3 => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];

export function computeMeshNormals(mesh: Pick<MeshData, 'positions' | 'indices'> & Partial<Pick<MeshData, 'normals'>>) {
    const { positions, indices } = mesh;
    validateTriangles(positions, indices);
    const normals = new Float64Array(positions.length);
    for (let i = 0; i < indices.length; i += 3) {
        const a = 3 * indices[i],
            b = 3 * indices[i + 1],
            c = 3 * indices[i + 2];
        const ux = positions[b] - positions[a],
            uy = positions[b + 1] - positions[a + 1],
            uz = positions[b + 2] - positions[a + 2];
        const vx = positions[c] - positions[a],
            vy = positions[c + 1] - positions[a + 1],
            vz = positions[c + 2] - positions[a + 2];
        const nx = uy * vz - uz * vy,
            ny = uz * vx - ux * vz,
            nz = ux * vy - uy * vx;
        for (let j = i; j < i + 3; j++) {
            const offset = 3 * indices[j];
            normals[offset] += nx;
            normals[offset + 1] += ny;
            normals[offset + 2] += nz;
        }
    }
    const computed = new Float32Array(normals.length);
    for (let i = 0; i < normals.length / 3; i++) {
        const n = vertex(normals, i);
        const fallback = mesh.normals ? vertex(mesh.normals, i) : ([0, 1, 0] as const);
        computed.set(n[0] || n[1] || n[2] ? unit(n) : fallback, i * 3);
    }

    return computed;
}

export function recomputeNormals(mesh: MeshData) {
    mesh.normals.set(computeMeshNormals(mesh));
}

export class MeshBuilder {
    positions: number[] = [];
    indices: number[] = [];
    normals: number[] = [];
    uvs: number[] = [];

    add(p: Vec3, n: Vec3, uv?: Vec2): number {
        const index = this.positions.length / 3;
        this.positions.push(...p);
        this.normals.push(...n);
        if (uv) this.uvs.push(...uv);

        return index;
    }
    mesh(): MeshData {
        const mesh = {
            positions: Float32Array.from(this.positions),
            normals: Float32Array.from(this.normals),
            indices: createMeshIndices(this.indices),
            ...(this.uvs.length ? { uv: Float32Array.from(this.uvs) } : {}),
        };
        validateMesh(mesh);
        return mesh;
    }
}

export function finite(value: number, name: string): number {
    if (!Number.isFinite(value)) throw new RangeError(name + ' must be finite');
    return value;
}

export function positive(value: number, name: string): number {
    if (finite(value, name) <= 0) throw new RangeError(name + ' must be positive');
    return value;
}

export function count(value: number, name: string, min: number, max = 2048): number {
    if (!Number.isInteger(value) || value < min || value > max) {
        throw new RangeError(name + ' must be an integer between ' + min + ' and ' + max);
    }
    return value;
}
