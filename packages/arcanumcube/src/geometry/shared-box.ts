import { MeshBuilder, dot, faceNormal, positive, recomputeNormals, unit, vertex, type Vec3 } from './mesh.js';

export function sharedBox(size: Vec3, radius: number, segments: number) {
    const half = size.map((v) => positive(v, 'Box dimension') / 2);
    const limit = Math.min(...half);
    if (!(radius >= 0 && radius <= limit))
        throw new RangeError('Bevel width must be between zero and half the smallest box dimension');
    const inner = half.map((v) => v - radius);
    const mesh = new MeshBuilder();
    const vertices = new Map<string, number>();
    const add = (sign: Vec3, normal: Vec3) => {
        const p = normal.map((n, i) => Math.fround(sign[i] * inner[i] + radius * n)) as [number, number, number];
        const key = p.join(',');
        const previous = vertices.get(key);
        if (previous !== undefined) return previous;
        const id = mesh.add(p, normal);
        vertices.set(key, id);
        return id;
    };
    const triangle = (a: number, b: number, c: number, outward: Vec3) => {
        if (a === b || b === c || c === a) return;
        const normal = faceNormal(vertex(mesh.positions, a), vertex(mesh.positions, b), vertex(mesh.positions, c));
        if (dot(normal, outward) < 0) mesh.indices.push(a, c, b);
        else mesh.indices.push(a, b, c);
    };
    const axisNormal = (axis: number, sign: number): Vec3 => [
        axis === 0 ? sign : 0,
        axis === 1 ? sign : 0,
        axis === 2 ? sign : 0,
    ];
    const corners: Vec3[] = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) corners.push([x, y, z]);

    // Six planar faces, each bounded by the ends of four edge strips.
    for (let axis = 0; axis < 3; axis++) {
        const u = (axis + 1) % 3,
            v = (axis + 2) % 3;
        for (const sign of [-1, 1]) {
            const n = axisNormal(axis, sign);
            const [a, b, c, d] = [
                [-1, -1],
                [1, -1],
                [1, 1],
                [-1, 1],
            ].map(([s, t]) => {
                const corner = corners.find((p) => p[axis] === sign && p[u] === s && p[v] === t)!;
                return add(corner, n);
            });
            triangle(a, b, c, n);
            triangle(a, c, d, n);
        }
    }

    if (radius) {
        const arc = (corner: Vec3, axis: number, step: number): Vec3 => {
            const next = (axis + 1) % 3;
            if (step === 0) return axisNormal(axis, corner[axis]);
            if (step === segments) return axisNormal(next, corner[next]);
            const angle = (Math.PI * step) / (2 * segments);
            const n: [number, number, number] = [0, 0, 0];
            n[axis] = corner[axis] * Math.cos(angle);
            n[next] = corner[next] * Math.sin(angle);
            return n;
        };
        for (const corner of corners) {
            const axes = [0, 1, 2].map((axis) => add(corner, axisNormal(axis, corner[axis])));
            const interior =
                segments > 1
                    ? [0, 1, 2].map((axis) =>
                          add(corner, unit(corner.map((s, i) => s * (i === axis ? 2 : 1)) as [number, number, number])),
                      )
                    : axes;
            triangle(interior[0], interior[1], interior[2], corner);
            for (let axis = 0; axis < 3; axis++) {
                const next = (axis + 1) % 3,
                    along = (axis + 2) % 3;
                const opposite = corners.find(
                    (p) => p[axis] === corner[axis] && p[next] === corner[next] && p[along] === 1,
                )!;
                const split = Math.ceil(segments / 2);
                for (let step = 0; step < segments; step++) {
                    const n = arc(corner, axis, step);
                    const m = arc(corner, axis, step + 1);
                    const a = add(corner, n),
                        b = add(corner, m);
                    if (segments > 1) {
                        triangle(a, b, interior[step < split ? axis : next], corner);
                        if (step + 1 === split) triangle(b, interior[next], interior[axis], corner);
                    }
                    if (corner[along] < 0) {
                        const c = add(opposite, n),
                            d = add(opposite, m);
                        triangle(a, c, d, n);
                        triangle(a, d, b, n);
                    }
                }
            }
        }
    }
    const result = mesh.mesh();
    if (!radius) recomputeNormals(result);
    return result;
}
