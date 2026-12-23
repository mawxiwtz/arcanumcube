export type Point = readonly [number, number];
export type RGB = readonly [number, number, number];
export type Quad = readonly [Point, Point, Point, Point];
export interface Geometry {
    corners: Quad;
    points: Point[];
    center: Point;
    scale: number;
    supportedCells?: readonly boolean[];
    sampleCenters?: readonly Point[];
}
export interface Observation extends Geometry {
    colors: (RGB | null)[];
}

type Candidate = Geometry & { score: number; support: Set<number>; matches: number[] };
type Blob = { point: Point; area: number; size: number };
type Seam = { first: number; second: number; error: number };
const nextCorner = (index: number) => (index + 1) % 4;

export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

// Pixel features are packed identically by the CPU and WebGPU paths.
function channelDelta(r: number, g: number, b: number, data: Uint8ClampedArray, offset: number) {
    return Math.max(Math.abs(r - data[offset]), Math.abs(g - data[offset + 1]), Math.abs(b - data[offset + 2]));
}

export class VisionWorkspace {
    features: Uint32Array = new Uint32Array();
    seen: Uint8Array = new Uint8Array();
    queue: Int32Array = new Int32Array();
    resize(length: number) {
        if (this.seen.length !== length) {
            this.seen = new Uint8Array(length);
            this.queue = new Int32Array(length);
        } else this.seen.fill(0);
    }
}
export function pixelFeatures(
    rgba: Uint8ClampedArray,
    width: number,
    previous?: Uint8ClampedArray,
    workspace = new VisionWorkspace(),
) {
    const length = rgba.length / 4;
    if (workspace.features.length !== length) workspace.features = new Uint32Array(length);
    const output = workspace.features;
    for (let i = 0; i < output.length; i++) {
        const p = i * 4;
        const r = rgba[p],
            g = rgba[p + 1],
            b = rgba[p + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const bucket =
            max < 45 || (max < 150 && max - min < 28)
                ? 0
                : max - min < 34
                  ? 1
                  : 100 * g > 113 * r && 100 * g > 110 * b
                    ? 2
                    : 100 * b > 105 * r && 100 * b > 103 * g
                      ? 3
                      : 100 * r > 120 * b && 100 * g > 120 * b && 100 * g > 72 * r
                        ? 4
                        : 5;
        const left = i % width ? channelDelta(r, g, b, rgba, p - 4) : 0;
        const above = i >= width ? channelDelta(r, g, b, rgba, p - width * 4) : 0;
        const motion = previous ? channelDelta(r, g, b, previous, p) : 0;
        output[i] = bucket | (Math.max(left, above) << 8) | (motion << 16);
    }
    return output;
}

function blobs(features: Uint32Array, width: number, height: number, workspace: VisionWorkspace) {
    workspace.resize(features.length);
    const { seen, queue } = workspace;
    const points: { point: Point; area: number; size: number }[] = [];
    for (let start = 0; start < features.length; start++) {
        const bucket = features[start] & 255;
        if (!bucket || seen[start]) continue;
        seen[start] = 1;
        queue[0] = start;
        let end = 1;
        let sx = 0,
            sy = 0,
            minX = width,
            minY = height,
            maxX = 0,
            maxY = 0;
        for (let cursor = 0; cursor < end; cursor++) {
            const i = queue[cursor];
            const x = i % width,
                y = Math.floor(i / width);
            sx += x;
            sy += y;
            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
            maxX = Math.max(maxX, x);
            maxY = Math.max(maxY, y);
            const visit = (j: number, edge: number) => {
                if (!seen[j] && (features[j] & 255) === bucket && ((features[edge] >>> 8) & 255) < 52) {
                    seen[j] = 1;
                    queue[end++] = j;
                }
            };
            if (x > 0) visit(i - 1, i);
            if (x + 1 < width) visit(i + 1, i + 1);
            if (y > 0) visit(i - width, i);
            if (y + 1 < height) visit(i + width, i + width);
        }
        const w = maxX - minX + 1,
            h = maxY - minY + 1;
        if (
            end >= 18 &&
            end <= features.length / 12 &&
            end / (w * h) > 0.37 &&
            Math.min(w, h) >= 4 &&
            Math.max(w, h) / Math.min(w, h) < 3 &&
            minX &&
            minY &&
            maxX + 1 < width &&
            maxY + 1 < height
        ) {
            points.push({ point: [sx / end, sy / end], area: end, size: Math.sqrt(end) });
        }
    }
    return points.sort((a, b) => b.area - a.area).slice(0, 90);
}

// The four arguments represent (0,0), (1,0), (1,1), (0,1).
export function project([a, b, c, d]: Quad) {
    const dx = a[0] - b[0] + c[0] - d[0],
        dy = a[1] - b[1] + c[1] - d[1];
    const x1 = b[0] - c[0],
        x2 = d[0] - c[0],
        y1 = b[1] - c[1],
        y2 = d[1] - c[1];
    const det = x1 * y2 - x2 * y1;
    if (Math.abs(det) < 1) return null;
    const g = (dx * y2 - x2 * dy) / det,
        h = (x1 * dy - dx * y1) / det;
    return (x: number, y: number): Point => {
        const z = g * x + h * y + 1;
        if (z < 0.2) return [Infinity, Infinity];
        return [
            (a[0] + (b[0] * (1 + g) - a[0]) * x + (d[0] * (1 + h) - a[0]) * y) / z,
            (a[1] + (b[1] * (1 + g) - a[1]) * x + (d[1] * (1 + h) - a[1]) * y) / z,
        ];
    };
}

// Measure how closely one face's opposite edge points toward the vanishing
// point of the shared direction on the other face, including points at infinity.
function vanishingError(corners: Quad, edge: number, p: Point, q: Point) {
    const [x, y] = corners[edge];
    const [ex, ey] = corners[nextCorner(edge)];
    const farStart = corners[(edge + 2) % 4];
    const farEnd = corners[(edge + 3) % 4];
    const dx = ex - x,
        dy = ey - y;
    const fx = farEnd[0] - farStart[0],
        fy = farEnd[1] - farStart[1];
    const w = dx * fy - dy * fx;
    const t = (farStart[0] - x) * fy - (farStart[1] - y) * fx;
    const vx = (x - (p[0] + q[0]) / 2) * w + dx * t;
    const vy = (y - (p[1] + q[1]) / 2) * w + dy * t;
    const length = Math.hypot(vx, vy) * distance(p, q);
    return length ? Math.abs(vx * (q[1] - p[1]) - vy * (q[0] - p[0])) / length : Infinity;
}

function findSeam(a: Candidate, b: Candidate): Seam | undefined {
    const scale = Math.min(a.scale, b.scale);
    if ([...a.support].some((id) => b.support.has(id))) return;
    let best: Seam | undefined;
    for (let first = 0; first < 4; first++) {
        const p = a.corners[first],
            q = a.corners[nextCorner(first)];
        if (cross(p, q, b.center) >= 0) continue;
        for (let second = 0; second < 4; second++) {
            const r = b.corners[second],
                s = b.corners[nextCorner(second)];
            if (cross(r, s, a.center) >= 0) continue;
            const gap = Math.max(distance(p, s), distance(q, r)) / scale;
            if (gap > 0.72) continue;
            const perspective = Math.max(
                vanishingError(a.corners, first, b.corners[(second + 2) % 4], b.corners[(second + 3) % 4]),
                vanishingError(b.corners, second, a.corners[(first + 2) % 4], a.corners[(first + 3) % 4]),
            );
            if (perspective > 0.26) continue;
            const error = gap + perspective;
            if (!best || error < best.error) best = { first, second, error };
        }
    }
    return best;
}

type Homogeneous = readonly [number, number, number];
const homogeneous = ([x, y]: Point): Homogeneous => [x, y, 1];
const intersect = ([x, y, z]: Homogeneous, [a, b, c]: Homogeneous): Homogeneous => [
    y * c - z * b,
    z * a - x * c,
    x * b - y * a,
];

function projectThirdFace(a: Candidate, b: Candidate, seam: Seam, blobs: Blob[], used: Set<number>) {
    const p = a.corners[seam.first],
        q = a.corners[nextCorner(seam.first)];
    const aStart = a.corners[(seam.first + 3) % 4],
        aEnd = a.corners[(seam.first + 2) % 4];
    const bStart = b.corners[(seam.second + 2) % 4],
        bEnd = b.corners[(seam.second + 3) % 4];
    const vanishing = (start: Point, end: Point) =>
        intersect(intersect(homogeneous(p), homogeneous(start)), intersect(homogeneous(q), homogeneous(end)));
    const va = vanishing(aStart, aEnd),
        vb = vanishing(bStart, bEnd);
    const proposals = [
        { root: p, left: aStart, right: bStart, leftVanishing: va, rightVanishing: vb },
        { root: q, left: bEnd, right: aEnd, leftVanishing: vb, rightVanishing: va },
    ];
    const maxEdge = Math.max(a.scale, b.scale) * 6;
    let best: (Candidate & { supportedCells: boolean[] }) | undefined;
    for (const { root, left, right, leftVanishing, rightVanishing } of proposals) {
        const [x, y, w] = intersect(
            intersect(homogeneous(left), rightVanishing),
            intersect(homogeneous(right), leftVanishing),
        );
        if (!w) continue;
        const corners: Quad = [root, left, [x / w, y / w], right];
        if (
            corners.some(
                (p, i) =>
                    distance(p, corners[nextCorner(i)]) > maxEdge ||
                    !(cross(p, corners[nextCorner(i)], corners[(i + 2) % 4]) > 0),
            )
        )
            continue;
        const map = project(corners);
        if (!map) continue;
        const points = Array.from({ length: 9 }, (_, i) => map(((i % 3) + 0.5) / 3, (Math.floor(i / 3) + 0.5) / 3));
        const scale = Math.min(distance(points[4], points[1]), distance(points[4], points[3]));
        if (!Number.isFinite(scale) || scale < 4) continue;
        const support = new Set<number>();
        const matches = points.map((point) => {
            let closest = -1,
                gap = scale * 0.42;
            blobs.forEach(({ point: center, size }, id) => {
                if (used.has(id) || support.has(id) || size < scale * 0.4 || size > scale * 2) return;
                const error = distance(point, center);
                if (error < gap) {
                    gap = error;
                    closest = id;
                }
            });
            if (closest >= 0) support.add(closest);
            return closest;
        });
        const cells = matches.flatMap((id, i) => (id >= 0 ? [i] : []));
        if (
            cells.length < 3 ||
            new Set(cells.map((i) => i % 3)).size < 2 ||
            new Set(cells.map((i) => Math.floor(i / 3))).size < 2
        )
            continue;
        if (!best || support.size > best.support.size) {
            best = {
                corners,
                points,
                center: points[4],
                scale,
                score: support.size,
                support,
                matches,
                supportedCells: matches.map((id) => id >= 0),
                sampleCenters: matches.map((id, i) => (id >= 0 ? blobs[id].point : points[i])),
            };
        }
    }
    return best;
}

function selectCube(candidates: Candidate[], blobs: Blob[]): Geometry[] {
    const faces = candidates.sort((a, b) => b.score - a.score).slice(0, 30);
    if (!faces.length) return [];
    type Link = { a: number; b: number; seam: Seam };
    const fallback = faces[0].support.size >= 7 ? [faces[0]] : [];
    let best = { ids: [] as number[], links: [] as Link[], score: -Infinity };
    const consider = (ids: number[], links: Link[]) => {
        const score =
            ids.reduce((total, id) => total + faces[id].score - 6, 6) -
            links.reduce((total, link) => total + link.seam.error, 0);
        if (score > best.score) best = { ids, links, score };
    };
    const seams = faces.map((a, i) => faces.map((b, j) => (i < j ? findSeam(a, b) : undefined)));
    for (let i = 0; i < faces.length; i++)
        for (let j = i + 1; j < faces.length; j++) {
            const ab = seams[i][j];
            if (!ab) continue;
            if (Math.max(faces[i].support.size, faces[j].support.size) < 7) continue;
            const firstLink = { a: i, b: j, seam: ab };
            consider([i, j], [firstLink]);
            for (let k = j + 1; k < faces.length; k++) {
                const ac = seams[i][k],
                    bc = seams[j][k];
                if (!ac || !bc) continue;
                // Reversed edges must meet at one and the same projected vertex on all faces.
                const meetsAtStart =
                    ab.first === nextCorner(ac.first) &&
                    nextCorner(ab.second) === bc.first &&
                    ac.second === nextCorner(bc.second);
                const meetsAtEnd =
                    nextCorner(ab.first) === ac.first &&
                    ab.second === nextCorner(bc.first) &&
                    nextCorner(ac.second) === bc.second;
                if (meetsAtStart || meetsAtEnd) {
                    consider([i, j, k], [firstLink, { a: i, b: k, seam: ac }, { a: j, b: k, seam: bc }]);
                }
            }
        }
    if (!best.links.length) return fallback;
    const points = best.ids.flatMap((id) => [...faces[id].corners]);
    const vertex = points.map((_, i) => i);
    for (const { a, b, seam } of best.links) {
        const offsetA = best.ids.indexOf(a) * 4,
            offsetB = best.ids.indexOf(b) * 4;
        for (const [i, j] of [
            [offsetA + seam.first, offsetB + nextCorner(seam.second)],
            [offsetA + nextCorner(seam.first), offsetB + seam.second],
        ]) {
            const from = vertex[j],
                to = vertex[i];
            vertex.forEach((id, k) => {
                if (id === from) vertex[k] = to;
            });
        }
    }
    const averages = new Map<number, Point>();
    const joined = vertex.map((id) => {
        const existing = averages.get(id);
        if (existing) return existing;
        const group = points.filter((_, i) => vertex[i] === id);
        const average = group.reduce<Point>(([x, y], p) => [x + p[0] / group.length, y + p[1] / group.length], [0, 0]);
        averages.set(id, average);
        return average;
    });
    const joinedFaces = best.ids.map((id, i) => {
        const face = faces[id];
        const [a, b, c, d] = joined.slice(i * 4, i * 4 + 4);
        const corners: Quad = [a, b, c, d];
        const map = project(corners);
        if (!map || corners.some((p, j) => cross(p, corners[nextCorner(j)], corners[(j + 2) % 4]) <= 0)) return null;
        const points = face.points.map((_, cell) => map(((cell % 3) + 0.5) / 3, (Math.floor(cell / 3) + 0.5) / 3));
        if (points.some((point) => !Number.isFinite(point[0]) || !Number.isFinite(point[1]))) return null;
        const supportedCells = face.matches.map(
            (blob, cell) => blob >= 0 && distance(blobs[blob].point, points[cell]) < face.scale * 0.48,
        );
        return { ...face, corners, points, center: points[4], supportedCells };
    });
    if (!joinedFaces.every((face) => face !== null)) return fallback;
    if (joinedFaces.length === 2) {
        const [a, b] = joinedFaces;
        const used = new Set([...a.support, ...b.support]);
        const third = projectThirdFace(a, b, best.links[0].seam, blobs, used);
        if (third) joinedFaces.push(third);
    }
    return joinedFaces;
}

export function detectFaces(
    features: Uint32Array,
    width: number,
    height: number,
    workspace = new VisionWorkspace(),
): Geometry[] {
    const blobsInFrame = blobs(features, width, height, workspace);
    const withinFrame = (corners: Quad) =>
        corners.every(([x, y]) => x >= -3 && y >= -3 && x <= width + 2 && y <= height + 2);
    const best: Candidate[] = [];
    for (const a of blobsInFrame) {
        // Assume the seed is the center sticker and find one neighboring 2×2 grid.
        const nearby = blobsInFrame
            .map((b) => ({ b, gap: distance(a.point, b.point) }))
            .filter(({ b, gap }) => {
                return gap > a.size * 0.72 && gap < a.size * 2.05 && b.size / a.size > 0.55 && b.size / a.size < 1.7;
            })
            .sort((b, c) => b.gap - c.gap)
            .slice(0, 10);
        let chosen: Candidate | undefined;
        for (const { b, gap: ab } of nearby)
            for (const { b: d, gap: ad } of nearby) {
                const scale = (ab + ad) / 2;
                if (cross(a.point, b.point, d.point) < ab * ad * 0.52) continue;
                const target: Point = [b.point[0] + d.point[0] - a.point[0], b.point[1] + d.point[1] - a.point[1]];
                const limit = (scale * 0.38) ** 2;
                for (const c of blobsInFrame) {
                    if ((c.point[0] - target[0]) ** 2 + (c.point[1] - target[1]) ** 2 >= limit) continue;
                    const map = project([a.point, b.point, c.point, d.point]);
                    if (!map) continue;
                    const corners: Quad = [map(-1.5, -1.5), map(1.5, -1.5), map(1.5, 1.5), map(-1.5, 1.5)];
                    if (!withinFrame(corners)) continue;
                    const support = new Set<number>();
                    const matches: number[] = [];
                    let residual = 0;
                    const points = Array.from({ length: 9 }, (_, i) => map((i % 3) - 1, Math.floor(i / 3) - 1));
                    for (const p of points) {
                        let winner = -1,
                            gapSquared = (scale * 0.34) ** 2;
                        blobsInFrame.forEach((blob, i) => {
                            if (blob.size >= a.size * 1.9 || blob.size <= a.size * 0.48) return;
                            const errorSquared = (p[0] - blob.point[0]) ** 2 + (p[1] - blob.point[1]) ** 2;
                            if (errorSquared < gapSquared) {
                                winner = i;
                                gapSquared = errorSquared;
                            }
                        });
                        if (winner >= 0) {
                            support.add(winner);
                            residual += Math.sqrt(gapSquared) / scale;
                        }
                        matches.push(winner);
                    }
                    const score = support.size - residual;
                    if (support.size >= 5 && (!chosen || score > chosen.score)) {
                        // The outer sticker centers span twice the baseline used to seed the grid.
                        // Using them when available reduces extrapolation from small centroid errors.
                        const outer = [matches[0], matches[2], matches[8], matches[6]];
                        const refined = outer.every((id) => id >= 0)
                            ? project([
                                  blobsInFrame[outer[0]].point,
                                  blobsInFrame[outer[1]].point,
                                  blobsInFrame[outer[2]].point,
                                  blobsInFrame[outer[3]].point,
                              ])
                            : null;
                        const refinedPoints =
                            refined && points.map((_, i) => refined((i % 3) / 2, Math.floor(i / 3) / 2));
                        const refinedCorners: Quad | null = refined && [
                            refined(-0.25, -0.25),
                            refined(1.25, -0.25),
                            refined(1.25, 1.25),
                            refined(-0.25, 1.25),
                        ];
                        chosen = { corners, center: a.point, points, scale, score, support, matches };
                        if (
                            refinedCorners &&
                            withinFrame(refinedCorners) &&
                            refinedPoints &&
                            refinedPoints.every((p, i) => distance(p, points[i]) < scale * 0.4)
                        ) {
                            chosen = {
                                ...chosen,
                                corners: refinedCorners,
                                center: refinedPoints[4],
                                points: refinedPoints,
                            };
                        }
                    }
                }
            }
        if (chosen) best.push(chosen);
    }
    return selectCube(best, blobsInFrame);
}

export const TAPS: Point[] = [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => [x, y] as const));

export function samplePositions(faces: Geometry[], width: number, height: number) {
    return Uint32Array.from(
        faces.flatMap((face) => {
            const map = project(face.corners)!;
            return face.points.flatMap((_, i) =>
                TAPS.map(([x, y]) => {
                    const pos = map(((i % 3) + 0.5 + x * 0.16) / 3, (Math.floor(i / 3) + 0.5 + y * 0.16) / 3);
                    const center = face.sampleCenters?.[i] ?? face.points[i];
                    const px = pos[0] + center[0] - face.points[i][0];
                    const py = pos[1] + center[1] - face.points[i][1];
                    return (
                        Math.max(0, Math.min(height - 1, Math.round(py))) * width +
                        Math.max(0, Math.min(width - 1, Math.round(px)))
                    );
                }),
            );
        }),
    );
}

export function unpackSamples(geometries: Geometry[], samples: Uint32Array): Observation[] {
    return geometries.map((face, f) => ({
        ...face,
        colors: face.points.map((_, p) => {
            if (face.supportedCells?.[p] === false) return null;
            const rgb: RGB[] = [];
            for (let i = 0; i < TAPS.length; i++) {
                const pixel = samples[(f * 9 + p) * TAPS.length + i];
                const channels: RGB = [pixel & 255, (pixel >>> 8) & 255, (pixel >>> 16) & 255];
                if (Math.max(...channels) >= 48) rgb.push(channels);
            }
            if (rgb.length < 6) return null;
            const median = (channel: number) =>
                rgb.map((color) => color[channel]).sort((a, b) => a - b)[Math.floor(rgb.length / 2)];
            const color: RGB = [median(0), median(1), median(2)];
            const scatter = rgb.filter((pixel) => pixel.some((value, k) => Math.abs(value - color[k]) > 48)).length;
            return scatter <= 2 ? color : null;
        }),
    }));
}

export function sampleCPU(rgba: Uint8ClampedArray, positions: Uint32Array) {
    return positions.map((i) => rgba[i * 4] | (rgba[i * 4 + 1] << 8) | (rgba[i * 4 + 2] << 16));
}
