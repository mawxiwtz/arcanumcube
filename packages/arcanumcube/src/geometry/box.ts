import { MeshBuilder, count, positive, unit, type Vec2 } from './mesh.js';
import type { BoxMeshOptions, BoxFace, MeshData, RoundedBoxMeshOptions, UVTransform } from './types.js';
import { sharedBox } from './shared-box.js';
type Point = [number, number, number];

// Stable face and grid order for per-face textures and cutouts.
const faces = [
    ['+x', 0, 1, 2, -1, 1, -1],
    ['-x', 0, -1, 2, 1, 1, -1],
    ['+y', 1, 1, 0, 1, 2, 1],
    ['-y', 1, -1, 0, 1, 2, -1],
    ['+z', 2, 1, 0, 1, 1, -1],
    ['-z', 2, -1, 0, -1, 1, -1],
] as const satisfies readonly (readonly [BoxFace, number, number, number, number, number, number])[];

function mapUV(u: number, v: number, transform?: UVTransform): Vec2 {
    switch (transform?.rotate ?? 0) {
        case 0:
            break;
        case 90:
            [u, v] = [1 - v, u];
            break;
        case 180:
            [u, v] = [1 - u, 1 - v];
            break;
        case 270:
            [u, v] = [v, 1 - u];
            break;
        default:
            throw new RangeError('Invalid face UV rotation');
    }
    return [transform?.flipU ? 1 - u : u, transform?.flipV ? 1 - v : v];
}

export function createRoundedBoxMesh(options: RoundedBoxMeshOptions): MeshData {
    return gridBox(options);
}

function gridBox(
    { width, height, depth, radius = 0, grid = [8, 8, 8], uv }: RoundedBoxMeshOptions,
    bevelSegments?: number,
): MeshData {
    const half = [width, height, depth].map((s) => positive(s, 'Box dimension') / 2);
    if (!(radius >= 0 && radius <= Math.min(...half))) throw new RangeError('Invalid box radius');
    if (grid.length !== 3) throw new RangeError('Invalid box grid');
    for (const cells of grid) count(cells, 'Grid cells', 1, 128);
    const inner = half.map((h) => h - radius);
    // Uniform coordinates keep samples for deformation. A rigid box only needs
    // subdivisions along its bevels and one cell across the remaining flat area.
    const coords = half.map((h, axis) => {
        const cells = grid[axis];
        if (!bevelSegments || !radius) return Array.from({ length: cells + 1 }, (_, i) => ((2 * i) / cells - 1) * h);
        const extent = inner[axis];
        const arc = Array.from({ length: bevelSegments }, (_, i) =>
            i === bevelSegments - 1 ? h : extent + radius * Math.tan((Math.PI * (i + 1)) / (4 * bevelSegments)),
        );
        return [...arc.map((v) => -v).reverse(), ...(extent ? [-extent, extent] : [0]), ...arc];
    });
    const mesh = new MeshBuilder();
    const settings = typeof uv === 'object' ? uv : undefined;
    if (settings?.basis !== undefined && !['projected', 'reference'].includes(settings.basis))
        throw new RangeError('Invalid UV basis');
    const shared = radius && !uv && !bevelSegments ? new Map<string, number>() : undefined;
    for (const [face, axis, sign, u, us, v, vs] of faces) {
        const cols = coords[u].length - 1,
            rows = coords[v].length - 1;
        const ids: number[] = [];
        for (let y = 0; y <= rows; y++)
            for (let x = 0; x <= cols; x++) {
                const p: Point = [0, 0, 0],
                    n: Point = [0, 0, 0];
                p[axis] = half[axis] * sign;
                n[axis] = sign;
                p[u] = coords[u][x] * us;
                p[v] = coords[v][y] * vs;
                const core = p.map((s, k) => Math.max(-inner[k], Math.min(inner[k], s)));
                const normal = radius ? unit([p[0] - core[0], p[1] - core[1], p[2] - core[2]]) : n;
                const point = radius ? (core.map((s, k) => s + radius * normal[k]) as Point) : p;
                const key = shared ? p.map(Math.fround).join(',') : '';
                const existing = shared?.get(key);
                if (existing !== undefined) {
                    ids.push(existing);
                    continue;
                }
                const ref = settings?.basis === 'projected' ? point : p;
                const tex = uv
                    ? mapUV(
                          ((ref[u] * us) / half[u] + 1) / 2,
                          ((ref[v] * vs) / half[v] + 1) / 2,
                          settings?.faces?.[face],
                      )
                    : undefined;
                const id = mesh.add(point, normal, tex);
                shared?.set(key, id);
                ids.push(id);
            }
        for (let y = 0; y < rows; y++)
            for (let x = 0; x < cols; x++) {
                const a = y * (cols + 1) + x,
                    b = a + cols + 1;
                mesh.indices.push(ids[a], ids[b], ids[a + 1], ids[b], ids[b + 1], ids[a + 1]);
            }
    }
    return mesh.mesh();
}

export function createBoxMesh({
    width,
    height,
    depth,
    sharedVertices = false,
    bevelRadius = 0,
    bevelSegments = 3,
}: BoxMeshOptions): MeshData {
    count(bevelSegments, 'Bevel segments', 1, 128);
    if (sharedVertices) return sharedBox([width, height, depth], bevelRadius, bevelSegments);
    return gridBox({ width, height, depth, radius: bevelRadius, grid: [1, 1, 1] }, bevelSegments);
}
