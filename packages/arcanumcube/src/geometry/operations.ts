import { unit, type Vec3 } from './mesh.js';
import type { MeshData, MeshTransform } from './types.js';
import { createMeshIndices, validateMesh } from './validation.js';

export function transformMesh(
    mesh: MeshData,
    { scale = 1, rotate = [0, 0, 0], translate = [0, 0, 0] }: MeshTransform,
): MeshData {
    validateMesh(mesh);
    const factors = typeof scale === 'number' ? [scale, scale, scale] : scale;
    if ([factors, rotate, translate].some((v) => v.length !== 3 || !v.every(Number.isFinite)) || factors.includes(0))
        throw new RangeError('Invalid mesh transform');
    const [cx, cy, cz] = rotate.map(Math.cos),
        [sx, sy, sz] = rotate.map(Math.sin);
    const apply = (values: Float32Array, normal = false) => {
        const out = new Float32Array(values.length);
        for (let i = 0; i < values.length; i += 3) {
            const [x, y, z] = factors.map((s, k) => (normal ? values[i + k] / s : values[i + k] * s));
            const y1 = y * cx - z * sx,
                z1 = y * sx + z * cx;
            const x2 = x * cy + z1 * sy,
                z2 = z1 * cy - x * sy;
            const p: Vec3 = [x2 * cz - y1 * sz, x2 * sz + y1 * cz, z2];
            out.set(normal ? unit(p) : p.map((v, k) => v + translate[k]), i);
        }
        return out;
    };
    const indices = mesh.indices.slice();
    if (factors.filter((v) => v < 0).length % 2)
        for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
    const result = {
        positions: apply(mesh.positions),
        normals: apply(mesh.normals, true),
        indices,
        uv: mesh.uv?.slice(),
        uv1: mesh.uv1?.slice(),
        morphPositions:
            mesh.morphPositions &&
            Object.fromEntries(Object.entries(mesh.morphPositions).map(([name, data]) => [name, apply(data)])),
    };
    validateMesh(result);
    return result;
}

export function mergeMeshes(meshes: readonly MeshData[]): MeshData {
    if (!meshes.length) throw new RangeError('Expected at least one mesh');
    const first = meshes[0];
    const names = Object.keys(first.morphPositions ?? {});
    let vertices = 0,
        indexCount = 0;
    for (const mesh of meshes) {
        validateMesh(mesh);
        if (
            !!first.uv !== !!mesh.uv ||
            !!first.uv1 !== !!mesh.uv1 ||
            Object.keys(mesh.morphPositions ?? {}).length !== names.length ||
            names.some((k) => !Object.hasOwn(mesh.morphPositions ?? {}, k))
        )
            throw new RangeError('Mismatched mesh attributes');
        vertices += mesh.positions.length / 3;
        indexCount += mesh.indices.length;
    }
    const join = (get: (m: MeshData) => Float32Array, width = 3) => {
        const data = new Float32Array(vertices * width);
        let offset = 0;
        for (const mesh of meshes) {
            const part = get(mesh);
            data.set(part, offset);
            offset += part.length;
        }
        return data;
    };
    const indices = new Uint32Array(indexCount);
    let offset = 0,
        i = 0;
    for (const mesh of meshes) {
        for (const index of mesh.indices) indices[i++] = offset + index;
        offset += mesh.positions.length / 3;
    }
    return {
        positions: join((m) => m.positions),
        normals: join((m) => m.normals),
        indices: createMeshIndices(indices),
        uv: first.uv && join((m) => m.uv!, 2),
        uv1: first.uv1 && join((m) => m.uv1!, 2),
        morphPositions:
            first.morphPositions &&
            Object.fromEntries(names.map((name) => [name, join((m) => m.morphPositions![name])])),
    };
}
