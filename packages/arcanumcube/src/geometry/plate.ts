import { MeshBuilder, count, finite, positive, type Vec2, type Vec3 } from './mesh.js';
import type { MeshData, RoundedPlateMeshOptions } from './types.js';
import { createRoundedBoxMesh } from './box.js';
import { createPlaneMesh } from './plane.js';
interface Sample {
    position: Vec3;
    normal: Vec3;
    uv: Vec2;
    face: string;
    region: string;
}
const f32 = ([x, y, z]: Vec3): Vec3 => [Math.fround(x), Math.fround(y), Math.fround(z)];
const positiveHalf = (value: number, name: string) => {
    const half = positive(value, name) / 2;
    positive(Math.fround(half), name + ' half extent in Float32');
    return half;
};
const sequence = (min: number, max: number, steps: number) =>
    Array.from({ length: steps + 1 }, (_, i) => (i === steps ? max : min + ((max - min) * i) / steps));

// The profile is swept along Y. Store the finished plate in XY, facing +Z.
class PlateBuilder extends MeshBuilder {
    private ids = new Map<string, number>();
    constructor(
        private withUV: boolean,
        private split: boolean,
    ) {
        super();
    }
    private sample(s: Sample) {
        const [x, y, z] = f32(s.position),
            [nx, ny, nz] = f32(s.normal);
        const uv: Vec2 | undefined = this.withUV ? [Math.fround(s.uv[0]), Math.fround(1 - s.uv[1])] : undefined;
        const key = [x, y, z, nx, ny, nz, this.split ? s.region : '', uv ? s.face : '', uv].join(':');
        const old = this.ids.get(key);
        if (old !== undefined) return old;
        const id = this.add([x, z, y], [nx, nz, ny], uv);
        this.ids.set(key, id);
        return id;
    }
    quad(a: Sample, b: Sample, c: Sample, d: Sample, reverse: boolean) {
        if (reverse) [b, d] = [d, b];
        const keys = [a, b, c, d].map((s) => f32(s.position).join(','));
        if (new Set(keys).size < 3) return;
        const triangle = (i: number, j: number, k: number) => {
            if (keys[i] === keys[j] || keys[j] === keys[k] || keys[k] === keys[i]) return;
            const samples = [a, b, c, d];
            this.indices.push(this.sample(samples[i]), this.sample(samples[k]), this.sample(samples[j]));
        };
        triangle(0, 1, 2);
        triangle(0, 2, 3);
    }
}
interface RimSample {
    p: Vec2;
    n: Vec2;
}
interface PlatePart {
    center: RimSample[];
    outer: RimSample[];
}

function plateLayout(half: Vec2, radius: number, inset: number, grid: Vec2, corners: number) {
    const [x, z] = half;
    const coreX = x - Math.max(radius, inset),
        coreZ = z - Math.max(radius, inset);
    const r = Math.max(radius - inset, 0);
    const xs = sequence(-coreX, coreX, grid[0]),
        zs = sequence(-coreZ, coreZ, grid[1]);
    const xFlip = [...xs].reverse(),
        zFlip = [...zs].reverse();
    const axes: Vec2[] = [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
    ];
    const straight: Vec2[][] = [
        xs.map((x) => [x, -coreZ]),
        zs.map((z) => [coreX, z]),
        xFlip.map((x) => [x, coreZ]),
        zFlip.map((z) => [-coreX, z]),
    ];
    const parts: PlatePart[] = [];
    const sample = (p: Vec2, n: Vec2): RimSample => ({
        p: [p[0] + r * n[0], p[1] + r * n[1]],
        n,
    });
    for (const [i, line] of straight.entries()) {
        const n = axes[i],
            m = axes[(i + 1) % 4];
        parts.push({ center: line.map((p) => ({ p, n })), outer: line.map((p) => sample(p, n)) });
        const p = line[line.length - 1];
        const arc = Array.from({ length: corners + 1 }, (_, k) => {
            if (k === 0) return sample(p, n);
            if (k === corners) return sample(p, m);
            const angle = (Math.PI * k) / (2 * corners);
            const c = Math.cos(angle),
                s = Math.sin(angle);
            return sample(p, [n[0] * c + m[0] * s, n[1] * c + m[1] * s]);
        });
        parts.push({ center: [{ p, n }], outer: arc });
    }
    return { xs, zs, parts };
}

export function createRoundedPlateMesh(options: RoundedPlateMeshOptions): MeshData {
    const { thickness = 0, cornerRadius = 0, cornerSegments = 4, grid = [8, 8], sideSegments = 1 } = options;
    const half: Vec2 = [positiveHalf(options.width, 'Width'), positiveHalf(options.height, 'Height')];
    const limit = Math.min(...half);
    if (finite(thickness, 'Thickness') < 0) throw new RangeError('Thickness must be nonnegative');
    if (finite(cornerRadius, 'Corner radius') < 0 || cornerRadius > limit)
        throw new RangeError('Corner radius must be between zero and half the shorter side');
    if (thickness) positiveHalf(thickness, 'Thickness');
    const bevel = finite(options.bevelRadius ?? 0, 'Edge bevel width');
    const steps = count(options.bevelSegments ?? 3, 'Edge bevel segments', 1, 64);
    count(sideSegments, 'Side segments', 1, 128);
    count(cornerSegments, 'Corner segments', 1, 64);
    count(grid[0], 'X grid cells', 1, 128);
    count(grid[1], 'Y grid cells', 1, 128);
    if (!cornerRadius && !thickness && !bevel) return createPlaneMesh({ ...options, grid, uv: options.uv ?? false });
    // When both caps collapse to points the only remaining profile is round.
    if (half[0] === half[1] && bevel <= thickness / 2 && bevel <= limit && Math.fround(bevel) === Math.fround(limit))
        return createRoundedBoxMesh({
            width: options.width,
            height: options.height,
            depth: thickness,
            radius: bevel,
            grid: [grid[0], grid[1], Math.max(...grid)],
            uv: options.uv,
        });
    if (bevel < 0 || bevel > thickness / 2 || bevel >= limit)
        throw new RangeError(
            'Edge bevel width must be at most half the thickness and smaller than half the shorter side',
        );
    if (Math.fround(bevel) === Math.fround(limit))
        throw new RangeError('Edge bevel leaves no distinct cap width at Float32 precision');
    const mesh = new PlateBuilder(!!options.uv, !bevel || !cornerRadius);
    const cap = plateLayout(half, cornerRadius, bevel, grid, cornerSegments);
    const upper = thickness / 2;
    function emitCap(sign: number) {
        const face = sign > 0 ? 'top' : 'bottom';
        const capHalf = [half[0] - bevel, half[1] - bevel];
        const at = ([x, z]: Vec2): Sample => ({
            position: [x, sign * upper, z],
            normal: [0, sign, 0],
            face,
            region: face,
            uv: [((sign * x) / capHalf[0] + 1) / 2, (z / capHalf[1] + 1) / 2],
        });
        const rows = cap.zs.map((z) => cap.xs.map((x) => at([x, z])));
        for (let j = 0; j < grid[1]; j++)
            for (let i = 0; i < grid[0]; i++)
                mesh.quad(rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i], sign > 0);
        // A disk or capsule has no rectangular core. Radial rows retain
        // deformation samples even when one or both core axes collapse.
        const radial = cap.xs[0] === cap.xs[grid[0]] || cap.zs[0] === cap.zs[grid[1]] ? Math.max(...grid) : 1;
        cap.parts.forEach(({ center, outer }) => {
            const row = (step: number) =>
                outer.map(({ p }, i) => {
                    const start = center.length === 1 ? center[0].p : center[i].p;
                    return at(
                        step === radial
                            ? p
                            : [
                                  start[0] + ((p[0] - start[0]) * step) / radial,
                                  start[1] + ((p[1] - start[1]) * step) / radial,
                              ],
                    );
                });
            let inner = row(0);
            for (let j = 0; j < radial; j++) {
                const next = row(j + 1);
                for (let i = 0; i < next.length - 1; i++)
                    mesh.quad(inner[i], next[i], next[i + 1], inner[i + 1], sign > 0);
                inner = next;
            }
        });
    }
    emitCap(1);
    if (!thickness) return mesh.mesh();
    emitCap(-1);

    const outer = plateLayout(half, cornerRadius, 0, grid, cornerSegments);
    const rim = outer.parts.flatMap(({ outer }, part) => outer.slice(0, -1).map((sample) => ({ ...sample, part })));
    const distance = [0];
    for (let i = 0; i < rim.length; i++) {
        const a = rim[i].p,
            b = rim[(i + 1) % rim.length].p;
        distance.push(distance[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const perimeter = distance[rim.length];
    const rims: Sample[][] = [];
    function addRing(y: number, inset: number, angle: number) {
        const layout =
            inset === 0 ? outer : inset === bevel ? cap : plateLayout(half, cornerRadius, inset, grid, cornerSegments);
        const at = layout.parts.flatMap(({ outer }) => outer.slice(0, -1));
        const ny = Math.sin(angle);
        const scale = Math.abs(angle) === Math.PI / 2 ? 0 : Math.cos(angle);
        const row = at.map(({ p: [x, z], n: [nx, nz] }, i): Sample => ({
            position: [x, y, z],
            normal: [nx * scale, ny, nz * scale],
            face: 'side',
            region: 'side',
            uv: [distance[i] / perimeter, y / thickness + 0.5],
        }));
        row.push({ ...row[0], uv: [1, row[0].uv[1]] });
        rims.push(row);
    }
    const lowerWall = Math.fround(-upper + bevel),
        upperWall = Math.fround(upper - bevel);
    function bevelRing(step: number, sign: number) {
        const angle = ((Math.PI / 2) * step) / steps;
        const full = step === steps;
        const inset = full ? bevel : bevel * (1 - Math.cos(angle));
        const y = Math.fround(sign * (full ? upper : upper - bevel + bevel * Math.sin(angle)));
        addRing(y, inset, sign * angle);
    }
    if (bevel) for (let step = steps; step > 0; step--) bevelRing(step, -1);
    for (const y of lowerWall === upperWall ? [lowerWall] : sequence(lowerWall, upperWall, sideSegments))
        addRing(y, 0, 0);
    if (bevel) for (let step = 1; step <= steps; step++) bevelRing(step, 1);
    for (let row = 0; row < rims.length - 1; row++) {
        const [a, b] = [rims[row], rims[row + 1]];
        for (let i = 0; i < rim.length; i++) {
            const samples = [a[i], b[i], b[i + 1], a[i + 1]] as const;
            if (cornerRadius === 0) {
                const [p, q, r, s] = samples.map((sample) => ({ ...sample, region: 'side-' + rim[i].part }));
                mesh.quad(p, q, r, s, false);
            } else mesh.quad(...samples, false);
        }
    }
    return mesh.mesh();
}
