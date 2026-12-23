import { MeshBuilder, positive, count } from './mesh.js';
import type { SphereMeshOptions, MeshData } from './types.js';
const tau = 2 * Math.PI;

export function createSphereMesh({ radius, segments = 32, rings = 16 }: SphereMeshOptions): MeshData {
    positive(radius, 'radius');
    count(segments, 'segments', 3);
    count(rings, 'rings', 2);
    const mesh = new MeshBuilder();

    for (let j = 0; j <= rings; j++)
        for (let i = 0; i <= segments; i++) {
            const phi = (Math.PI * j) / rings,
                theta = (tau * (i % segments)) / segments;
            const s = j === 0 || j === rings ? 0 : Math.sin(phi);
            const x = s * Math.cos(theta),
                y = Math.cos(phi),
                z = s * Math.sin(theta);
            mesh.add([radius * x, radius * y, radius * z], [x, y, z], [i / segments, j / rings]);
        }
    for (let j = 0; j < rings; j++)
        for (let i = 0; i < segments; i++) {
            const a = j * (segments + 1) + i,
                b = a + segments + 1;
            if (j > 0) mesh.indices.push(a, a + 1, b);
            if (j < rings - 1) mesh.indices.push(a + 1, b + 1, b);
        }
    return mesh.mesh();
}
