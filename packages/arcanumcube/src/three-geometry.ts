import { BufferAttribute, BufferGeometry } from 'three';
import type { MeshData } from './geometry.js';
import { validateMesh } from './geometry/validation.js';

/** Three.js materials use bottom-origin UVs. Keep the source mesh available for other backends. */
export function toThreeGeometry(mesh: MeshData): BufferGeometry {
    validateMesh(mesh);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(mesh.positions.slice(), 3));
    geometry.setAttribute('normal', new BufferAttribute(mesh.normals.slice(), 3));
    geometry.setIndex(new BufferAttribute(mesh.indices.slice(), 1));
    for (const name of ['uv', 'uv1'] as const) {
        const data = mesh[name]?.slice();
        if (!data) continue;
        for (let i = 1; i < data.length; i += 2) data[i] = 1 - data[i];
        geometry.setAttribute(name, new BufferAttribute(data, 2));
    }
    if (mesh.morphPositions)
        geometry.morphAttributes.position = Object.entries(mesh.morphPositions).map(([name, positions]) => {
            const attribute = new BufferAttribute(positions.slice(), 3);
            attribute.name = name;
            return attribute;
        });
    return geometry;
}
