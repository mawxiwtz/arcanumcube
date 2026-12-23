import type { MeshData, MeshIndexArray } from './types.js';

export function createMeshIndices(values: ArrayLike<number>): MeshIndexArray {
    let max = 0;
    for (let i = 0; i < values.length; i++) {
        const v = values[i];
        if (!Number.isInteger(v) || v < 0 || v > 0xffffffff) throw new RangeError('Invalid vertex index');
        max = Math.max(max, v);
    }
    return max <= 65535 ? Uint16Array.from(values) : Uint32Array.from(values);
}

export function validateTriangles(positions: Float32Array, indices: MeshIndexArray) {
    if (!(positions instanceof Float32Array) || positions.length % 3 || !positions.every(Number.isFinite))
        throw new RangeError('Invalid positions');
    if (
        !(indices instanceof Uint16Array || indices instanceof Uint32Array) ||
        indices.length % 3 ||
        indices.some((i) => i >= positions.length / 3)
    )
        throw new RangeError('Invalid triangle indices');
}

export function validateMesh(mesh: MeshData): void {
    const { positions, indices, normals, uv, uv1 } = mesh;
    validateTriangles(positions, indices);
    const check = (data: Float32Array, length: number, name: string) => {
        if (!(data instanceof Float32Array) || data.length !== length || !data.every(Number.isFinite))
            throw new RangeError('Invalid ' + name);
    };
    check(normals, positions.length, 'normals');
    if (uv) check(uv, (positions.length / 3) * 2, 'uv');
    if (uv1) check(uv1, (positions.length / 3) * 2, 'uv1');
    for (const [name, values] of Object.entries(mesh.morphPositions ?? {}))
        check(values, positions.length, 'morph ' + name);
}
