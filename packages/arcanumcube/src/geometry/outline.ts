import type { MeshData } from './types.js';
import { MeshBuilder, count, finite, positive, unit, type Vec2, type Vec3 } from './mesh.js';

const orient = (a: Vec2, b: Vec2, c: Vec2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

export function roundedRectangleOutline(
    width: number,
    depth: number,
    radius: number,
    segments: number,
    inset = 0,
): Vec2[] {
    const x = positive(width, 'width') / 2;
    const z = positive(depth, 'depth') / 2;
    count(segments, 'Corner segments', 1, 128);
    const limit = Math.min(x, z);
    if (!(radius > 0 && radius <= limit))
        throw new RangeError('Corner radius must be positive and at most half the shortest rectangle side');
    if (!(inset < limit)) throw new RangeError('Bevel inset must be smaller than half the shortest rectangle side');
    // Keep the same sample slots as the outer outline. Once the arc radius
    // reaches zero, all samples in that corner map to one ring vertex.
    const corner = Math.max(radius - inset, 0);
    const center = Math.max(radius, inset);
    const points: Vec2[] = [];
    const axes: Vec2[] = [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
    ];
    for (let i = 0; i < axes.length; i++) {
        const [a, b] = axes[i];
        const [c, d] = axes[(i + 1) % axes.length];
        const cx = (a + c) * (x - center);
        const cz = (b + d) * (z - center);
        // A vanished straight edge shares the next arc's first sample.
        const end = (i % 2 === 0 ? x : z) === radius ? segments - 1 : segments;
        for (let j = 0; j <= end; j++) {
            if (j === 0) points.push([cx + a * corner, cz + b * corner]);
            else if (j === segments) points.push([cx + c * corner, cz + d * corner]);
            else {
                const angle = (Math.PI * j) / (2 * segments);
                const u = corner * Math.cos(angle),
                    v = corner * Math.sin(angle);
                points.push([cx + a * u + c * v, cz + b * u + d * v]);
            }
        }
    }
    return points;
}

function outlinePerimeter(input: readonly Vec2[], keepCollinear: boolean) {
    count(input.length, 'outline vertices', 3);
    for (const p of input) {
        if (!Array.isArray(p) || p.length !== 2) throw new RangeError('Expected a single outline of [x,z] points');
        finite(p[0], 'Outline coordinate');
        finite(p[1], 'Outline coordinate');
    }
    const span = Math.max(...input.map((p) => Math.max(Math.abs(p[0] - input[0][0]), Math.abs(p[1] - input[0][1]))));
    positive(span, 'Outline extent');
    const points = input.map(([x, z]): Vec2 => [(x - input[0][0]) / span, (z - input[0][1]) / span]);
    const eps = 1e-12;
    const between = (a: number, b: number, x: number) => x >= Math.min(a, b) - eps && x <= Math.max(a, b) + eps;
    const on = (a: Vec2, b: Vec2, c: Vec2) =>
        Math.abs(orient(a, b, c)) <= eps && between(a[0], b[0], c[0]) && between(a[1], b[1], c[1]);
    const length = points.length;
    let area = 0;
    for (let i = 0; i < length; i++) {
        const a = points[i],
            b = points[(i + 1) % length],
            c = points[(i + 2) % length];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) <= eps || on(a, b, c) || on(b, c, a)) {
            throw new RangeError('Outline contains a duplicate vertex or overlapping edges');
        }
        area += a[0] * b[1] - a[1] * b[0];
        for (let j = i + 2; j < length; j++) {
            if (i === 0 && j === length - 1) continue;
            const c = points[j],
                d = points[(j + 1) % length];
            const opposite = (x: number, y: number) => (x > eps && y < -eps) || (y > eps && x < -eps);
            if (
                on(a, b, c) ||
                on(a, b, d) ||
                on(c, d, a) ||
                on(c, d, b) ||
                (opposite(orient(a, b, c), orient(a, b, d)) && opposite(orient(c, d, a), orient(c, d, b)))
            ) {
                throw new RangeError('Outline is self-intersecting');
            }
        }
    }
    if (Math.abs(area) <= eps) throw new RangeError('Outline area must be nonzero');
    const ccw = points.map((_, i) => i);
    if (area < 0) ccw.reverse();
    // Remove collinear points from both the caps and side walls.
    const perimeter = keepCollinear
        ? ccw
        : ccw.filter(
              (id, i) =>
                  Math.abs(orient(points[ccw[(i + length - 1) % length]], points[id], points[ccw[(i + 1) % length]])) >
                  eps,
          );
    return { points, perimeter };
}

export function validateOutline(input: readonly Vec2[]): void {
    outlinePerimeter(input, true);
}

export function triangulateOutline(input: readonly Vec2[], keepCollinear = false) {
    const { points, perimeter } = outlinePerimeter(input, keepCollinear);
    const eps = 1e-12;
    const remaining = perimeter.slice();
    const triangles: number[][] = [];
    while (remaining.length > 3) {
        const size = remaining.length;
        const ear = remaining.findIndex((b, i) => {
            const a = remaining[(i + size - 1) % size],
                c = remaining[(i + 1) % size];
            if (orient(points[a], points[b], points[c]) <= eps) return false;
            return !remaining.some(
                (p) =>
                    p !== a &&
                    p !== b &&
                    p !== c &&
                    orient(points[a], points[b], points[p]) >= -eps &&
                    orient(points[b], points[c], points[p]) >= -eps &&
                    orient(points[c], points[a], points[p]) >= -eps,
            );
        });
        if (ear < 0) throw new RangeError('Outline could not be triangulated');
        triangles.push([remaining[(ear + size - 1) % size], remaining[ear], remaining[(ear + 1) % size]]);
        remaining.splice(ear, 1);
    }
    triangles.push(remaining);
    return { perimeter, triangles };
}

export function indexedOutlineMesh(input: readonly Vec2[]): MeshData {
    const { triangles } = triangulateOutline(input, true);
    const mesh = new MeshBuilder();
    for (const [x, z] of input) mesh.add([x, 0, z], [0, 1, 0]);
    for (const [a, b, c] of triangles) mesh.indices.push(a, c, b);

    return mesh.mesh();
}

function perimeterNormals(points: readonly Vec3[]): Vec3[] {
    const edges = points.map(([x, , z], i) => {
        const [u, , v] = points[(i + 1) % points.length];
        return unit([v - z, 0, x - u]);
    });
    return edges.map(([x, , z], i) => {
        const [u, , v] = edges[(i + edges.length - 1) % edges.length];
        return unit([x + u, 0, z + v]);
    });
}

export function extrudeRectangle(
    input: readonly Vec2[],
    depth: number,
    width: number,
    segments: number,
    insetOutline: (inset: number) => readonly Vec2[],
): MeshData {
    const half = depth / 2;
    if (!(width >= 0 && width <= half))
        throw new RangeError('Extrusion bevel width must be between zero and half the depth');
    const { perimeter } = outlinePerimeter(input, true);
    const points = perimeter.map((i) => input[i]);

    const low = -half;
    const high = half;
    const mesh = new MeshBuilder();
    interface Ring {
        points: Vec3[];
        slots: number[];
        ids: number[];
    }
    const rings: Ring[] = [];
    const addRing = (y: number, inset: number, angle = 0) => {
        const profile = inset ? insetOutline(inset) : undefined;
        const ring: Ring = { points: [], slots: [], ids: [] };
        const slots = new Map<string, number>();
        for (const [i, [x, z]] of points.entries()) {
            const point = profile ? profile[perimeter[i]] : [x, z];
            const key = point.join(',');
            let slot = slots.get(key);
            if (slot === undefined) {
                slot = ring.points.length;
                slots.set(key, slot);
                const vertex: Vec3 = [point[0], y, point[1]];
                ring.points.push(vertex);
            }
            ring.slots.push(slot);
        }
        const vertical = Math.sin(angle);
        const horizontal = Math.abs(angle) === Math.PI / 2 ? 0 : Math.cos(angle);
        const normals = horizontal ? perimeterNormals(ring.points) : [];
        for (const [i, point] of ring.points.entries()) {
            const normal = normals[i];
            ring.ids.push(
                mesh.add(point, normal ? [horizontal * normal[0], vertical, horizontal * normal[2]] : [0, vertical, 0]),
            );
        }
        rings.push(ring);
    };
    const bevelSample = (step: number) => {
        if (step === segments) return { rise: 0, inset: width, angle: Math.PI / 2 };
        const angle = (Math.PI * step) / (2 * segments);
        return { rise: width * (1 - Math.sin(angle)), inset: width * (1 - Math.cos(angle)), angle };
    };
    if (width) {
        for (let step = segments; step > 0; step--) {
            const { rise, inset, angle } = bevelSample(step);
            addRing(low + rise, inset, -angle);
        }
    }
    // Merge bevel rings whose wall would collapse when rendered in Float32.
    const lowerWall = Math.fround(low + width);
    const upperWall = Math.fround(high - width);
    addRing(low + width, 0);
    if (!width || upperWall !== lowerWall) addRing(high - width, 0);
    if (width) {
        for (let step = 1; step <= segments; step++) {
            const { rise, inset, angle } = bevelSample(step);
            addRing(high - rise, inset, angle);
        }
    }
    const bottom = rings[0],
        top = rings[rings.length - 1];
    const cap = bottom.points.map(([x, , z]): Vec2 => [x, z]);
    const { triangles } = triangulateOutline(cap, true);
    const bottomCap = bottom.points.map((p) => mesh.add(p, [0, -1, 0]));
    const topCap = top.points.map((p) => mesh.add(p, [0, 1, 0]));
    for (const [a, b, c] of triangles) {
        mesh.indices.push(bottomCap[a], bottomCap[b], bottomCap[c], topCap[a], topCap[c], topCap[b]);
    }
    for (let row = 0; row < rings.length - 1; row++) {
        const lower = rings[row],
            upper = rings[row + 1];
        for (let i = 0; i < points.length; i++) {
            const j = (i + 1) % points.length;
            const a = lower.slots[i],
                b = upper.slots[i];
            const c = upper.slots[j],
                d = lower.slots[j];
            if (b !== c) mesh.indices.push(lower.ids[a], upper.ids[b], upper.ids[c]);
            if (a !== d) mesh.indices.push(lower.ids[a], upper.ids[c], lower.ids[d]);
        }
    }
    return mesh.mesh();
}
