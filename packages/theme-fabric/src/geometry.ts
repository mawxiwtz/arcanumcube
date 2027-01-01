import { computeMeshNormals, createRoundedBoxMesh, createRoundedPlateMesh } from '@arcanumcube/arcanumcube/geometry';
import type { CubeGeometryOptions } from '@arcanumcube/arcanumcube/plugin';
// Bend the patch and its running stitches over the same crown as the cushion.
export function createFabricMeshes(dimensions: CubeGeometryOptions | undefined, puff: number) {
    const cells = 24;
    const size = dimensions?.body?.size ?? 0.99;
    const patchSize = dimensions?.sticker?.size ?? size * 0.8;
    const thickness = dimensions?.sticker?.thickness ?? size * 0.038;
    const radius = Math.min(patchSize / 2, dimensions?.sticker?.cornerRadius ?? patchSize * 0.115);
    const bevel = Math.min(thickness / 2, patchSize / 2, dimensions?.sticker?.bevelRadius ?? 0.012 * size);
    const sticker = createRoundedPlateMesh({
        width: patchSize,
        height: patchSize,
        thickness,
        cornerRadius: radius,
        bevelRadius: bevel,
        grid: [20, 20],
        cornerSegments: 8,
        sideSegments: 2,
        uv: true,
    });
    const offset = size / 2 + thickness / 2 + 0.001;
    const taper = 0.09 * puff;
    function bend(points: Float32Array) {
        for (let i = 0; i < points.length; i += 3) {
            const x = ((2 * points[i]) / size) ** 2,
                y = ((2 * points[i + 1]) / size) ** 2;
            points[i] *= 1 - taper * (1 + y);
            points[i + 1] *= 1 - taper * (1 + x);
            points[i + 2] -= (size / 2) * taper * (x + y);
        }
    }
    bend(sticker.positions);
    sticker.normals.set(computeMeshNormals(sticker));

    const body = createRoundedBoxMesh({
        width: size,
        height: size,
        depth: size,
        radius: dimensions?.body?.bevelRadius ?? size * (0.035 + 0.14 * puff),
        grid: [cells, cells, cells],
        uv: true,
    });
    const p = body.positions;
    // Taper towards the edges while keeping face centres within the original bounds.
    for (let i = 0; i < p.length; i += 3) {
        const x = ((2 * p[i]) / size) ** 2,
            y = ((2 * p[i + 1]) / size) ** 2,
            z = ((2 * p[i + 2]) / size) ** 2;
        p[i] *= 1 - taper * (y + z);
        p[i + 1] *= 1 - taper * (x + z);
        p[i + 2] *= 1 - taper * (x + y);
    }
    body.normals.set(computeMeshNormals(body));
    // The unpickable centre uses the shared body geometry.
    return { body: { ...body, uv1: body.uv }, sticker, bend, thickness, radius, bevel, offset, patchSize };
}

// One indexed mesh per patch. Each short tube arches above the cloth and
// dips below it at both ends, with even spacing around the rounded corners.
export function createStitches(
    size: number,
    corner: number,
    thickness: number,
    bevel: number,
    bend: (p: Float32Array) => void,
) {
    const inset = Math.min(size * 0.18, bevel + size * 0.034);
    const half = size / 2 - inset;
    const r = Math.min(half, Math.max(size * 0.03, corner - inset));

    // Repeat a straight run and quarter-circle at constant distance along each side.
    const run = 2 * (half - r);
    const sideLength = run + (Math.PI * r) / 2;
    const vertices: number[] = [],
        indices: number[] = [];
    const count = 40,
        sides = 6,
        steps = 6;
    for (let i = 0; i < count; i++) {
        for (let j = 0; j <= steps; j++) {
            const t = j / steps;

            const distance = (4 * (i + 0.1 + 0.8 * t)) / count;
            const side = Math.floor(distance);
            const d = (distance - side) * sideLength;
            const theta = (side * Math.PI) / 2;
            const arc = Math.max(0, (d - run) / r);
            const x = half - r + r * Math.cos(arc);
            const y = Math.min(d, run) - run / 2 + r * Math.sin(arc);
            const cx = x * Math.cos(theta) - y * Math.sin(theta);
            const cy = x * Math.sin(theta) + y * Math.cos(theta);
            const height = thickness / 2 + size * (0.008 - 0.026 * (2 * t - 1) ** 4);
            const start = vertices.length / 3;
            for (let k = 0; k < sides; k++) {
                const angle = (2 * Math.PI * k) / sides;
                const width = 0.012 * size * Math.cos(angle);
                vertices.push(
                    cx - width * Math.cos(theta + arc),
                    cy - width * Math.sin(theta + arc),
                    height + 0.008 * size * Math.sin(angle),
                );
                const a = start + k,
                    b = start + ((k + 1) % sides);
                if (j) indices.push(a - sides, b - sides, a, a, b - sides, b);
            }
        }
    }

    const positions = new Float32Array(vertices);
    bend(positions);
    const mesh = { positions, indices: new Uint16Array(indices) };
    return { ...mesh, normals: computeMeshNormals(mesh) };
}
