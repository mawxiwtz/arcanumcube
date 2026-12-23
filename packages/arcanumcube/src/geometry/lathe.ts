import { MeshBuilder, count, finite, recomputeNormals } from './mesh.js';
import { validateOutline } from './outline.js';

import type { MeshData, LatheMeshOptions } from './types.js';

export function createLatheMesh({ profile, segments = 32 }: LatheMeshOptions): MeshData {
    count(profile.length, 'Profile points', 2, 2046);
    count(segments, 'segments', 3);
    const last = profile.length - 1;
    profile.forEach((point, i) => {
        if (!Array.isArray(point) || point.length !== 2)
            throw new RangeError('Expected a profile point of [y, radius]');
        const [y, radius] = point;
        finite(y, 'Profile height');
        if (finite(radius, 'Profile radius') < 0 || (!radius && i !== 0 && i !== last))
            throw new RangeError('Profile radii must be positive except at the endpoints');
    });
    if (profile[0][0] === profile[last][0]) throw new RangeError('Profile endpoint heights must differ');
    const ordered = profile[0][0] < profile[last][0] ? profile : [...profile].reverse();
    const section = ordered.slice();
    if (ordered[last][1]) section.push([ordered[last][0], 0]);
    if (ordered[0][1]) section.push([ordered[0][0], 0]);
    validateOutline(section);

    const mesh = new MeshBuilder();
    const starts = ordered.map(([y, radius]) => {
        const start = mesh.positions.length / 3;
        if (!radius) mesh.add([0, y, 0], [0, 1, 0]);
        else
            for (let i = 0; i < segments; i++) {
                const angle = (2 * Math.PI * i) / segments;
                mesh.add([radius * Math.cos(angle), y, radius * Math.sin(angle)], [0, 1, 0]);
            }
        return start;
    });
    for (let row = 0; row < last; row++) {
        const lower = ordered[row][1],
            upper = ordered[row + 1][1];
        for (let i = 0; i < segments; i++) {
            const j = (i + 1) % segments;
            const a = starts[row] + (lower ? i : 0),
                d = starts[row] + (lower ? j : 0);
            const b = starts[row + 1] + (upper ? i : 0),
                c = starts[row + 1] + (upper ? j : 0);
            if (upper) mesh.indices.push(a, b, c);
            if (lower) mesh.indices.push(a, c, d);
        }
    }
    for (const row of [0, last]) {
        const [, radius] = ordered[row];
        if (!radius) continue;
        const start = starts[row];
        for (let i = 1; i < segments - 1; i++) {
            const a = start + i,
                b = start + ((i + 1) % segments);
            if (row === 0) mesh.indices.push(start, a, b);
            else mesh.indices.push(start, b, a);
        }
    }
    const result = mesh.mesh();
    recomputeNormals(result);
    return result;
}
