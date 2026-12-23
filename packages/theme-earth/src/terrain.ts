import { Color, type Material, type Mesh } from 'three';
import { Shapes, clamp, type V } from './shapes.js';
import { palette, type Settings } from './settings.js';

const { sin, cos, hypot, abs, exp, max, min } = Math;
export const river = (x: number) => 0.38 * sin(x * 3.4) + 0.16 * sin(x * 6 + 1);
const hill = (x: number, y: number, r: number) => max(0, 1 - hypot(x, y) / r);
export const island = (x: number, y: number) =>
    max(hill(x + 0.89, y - 0.86, 0.37), hill(x - 0.94, y + 0.84, 0.42), hill(x - 1.32, y - 0.99, 0.22));
const crater = (x: number, y: number) => hypot(x + 0.04, y - 0.08);
function lava(x: number, y: number) {
    const r = crater(x, y),
        a = Math.atan2(y - 0.08, x + 0.04);
    return r < 0.185 || abs(sin(a * 3 + 0.65 * sin(5 * r) + 0.4)) * r < 0.049;
}
const lake = (x: number, y: number) => hypot((x + 1.02) * 0.85, y + 0.93);
const oasis = (x: number, y: number) => hypot(x - 1, y + 1);
export function waterway(face: number, x: number, y: number) {
    if (face === 0) return lake(x, y) < 0.3;
    if (face === 1) return abs(y - river(x) + 0.32) < 0.094;
    if (face === 4) return island(x, y) < 0.14;
    if (face === 5) return abs(y - river(x)) < 0.09;
    return face === 3 && oasis(x, y) < 0.23;
}
export function wave(x: number, y: number, t: number) {
    return 0.6 * sin(x * 8 + y * 5 + t * 2) + 0.32 * sin(y * 15 - x * 6 + t * 1.4) + 0.18 * cos(x * 17 + y * 8 - t * 2);
}
export function elevation(config: Settings, face: number, x: number, y: number, time = 0) {
    const h = config.heights[face];
    const n = 0.5 + 0.24 * sin(12 * x + config.seed) * cos(y * 11) + 0.26 * sin(7 * y - 5 * x);
    let shape: number;
    switch (face) {
        case 0: {
            const peaks = max(
                hill(x + 0.68, y - 0.84, 0.94),
                hill(x - 0.23, y - 0.61, 0.77) * 0.89,
                hill(x - 1, y + 0.24, 0.81) * 0.69,
                hill(x + 0.98, y + 0.12, 0.55) * 0.53,
            );
            shape = lake(x, y) < 0.3 ? 0.015 : 0.06 * n + peaks * (0.92 + 0.22 * n);
            break;
        }
        case 1:
            shape =
                0.035 +
                clamp((abs(y - river(x) + 0.32) - 0.08) * 6) * (0.31 + 0.36 * n + 0.32 * hill(x + 0.3, y - 1, 1));
            break;
        case 2: {
            const r = crater(x, y);
            shape = r < 0.185 ? 0.78 : min(0.98, max(0.04, 1.1 - r * 0.95)) * (0.87 + 0.24 * n) + 0.09 * n;
            break;
        }
        case 3:
            shape =
                clamp((oasis(x, y) - 0.23) * 5) *
                (0.37 + 0.24 * sin(6 * x + sin(y * 3) * 1.7) + 0.19 * cos(7 * y - x * 2) + 0.16 * n);
            break;
        case 4:
            return 0.071 + h * wave(x, y, time) + island(x, y) * 0.19;
        default: {
            const d = abs(y - river(x));
            const depth = clamp((d - 0.085) * 3.4);
            shape = depth * (0.58 + 0.16 * n + 0.22 * cos(5 * x - 3 * y)) + 0.08 * Math.floor(depth * 3);
        }
    }
    return 0.055 + h * shape;
}
const sides = [0xe0f2ff, 0x77a837, 0xb62920, 0xfbc751, 0x117dd6, 0xe57331];
function surface(face: number, x: number, y: number, h: number) {
    switch (face) {
        case 0:
            return lake(x, y) < 0.3
                ? 0x7de3ed
                : h > 0.21 && h < 0.32 && sin(14 * x + 9 * y) > 0.25
                  ? 0x91acc0
                  : 0xeaf8ff;
        case 1:
            return waterway(face, x, y) ? 0x3fd5d7 : sin(4 * x + 5 * y) > 0 ? 0x89cc45 : 0x56b83e;
        case 2:
            return lava(x, y) ? 0xff6b08 : h > 0.32 ? 0x8e302c : sin(8 * y + x * 3) > 0.25 ? 0xd73a21 : 0xb82c23;
        case 3:
            return oasis(x, y) < 0.23 ? 0x31ccbe : sin(6 * x + sin(y * 3) * 1.7) > 0.45 ? 0xffdf74 : 0xffc347;
        case 4:
            return island(x, y) > 0.14
                ? 0xffdf83
                : island(x, y) > 0
                  ? 0x2ae2d1
                  : sin(x * 4 + y * 3) > 0.42
                    ? 0x149fee
                    : 0x1076d8;
        default:
            return waterway(face, x, y) ? 0x33bed5 : [0xf47932, 0xffac56, 0xcf5424, 0xfa8a3c][Math.floor(h * 35) % 4];
    }
}
export type Tick = (time: number, celebration: number) => void;
export function landscape(
    config: Settings,
    face: number,
    cx: number,
    cy: number,
    material: Material,
    ticks: Tick[],
    tint: number,
) {
    const { motion, divisions } = config;
    const count = face === 2 ? Math.max(16, divisions) : divisions;
    const s = new Shapes();
    const grid: V[][] = [];
    for (let j = 0; j <= count; j++) {
        const row: V[] = [];
        for (let i = 0; i <= count; i++) {
            const x = i / count - 0.5,
                y = j / count - 0.5;
            row.push([x, y, elevation(config, face, x + cx, y + cy)]);
        }
        grid.push(row);
    }
    const streams: number[] = [];
    function facet(a: V, b: V, c: V) {
        const x = (a[0] + b[0] + c[0]) / 3 + cx,
            y = (a[1] + b[1] + c[1]) / 3 + cy;
        const col = surface(face, x, y, (a[2] + b[2] + c[2]) / 3);
        if ((face === 2 && lava(x, y)) || ((face === 1 || face === 5) && waterway(face, x, y)))
            streams.push(s.xyz.length / 3);
        s.tri(a, b, c, col, 0.96 + 0.07 * sin(63 * x + 27 * y));
    }
    for (let j = 0; j < count; j++)
        for (let i = 0; i < count; i++) {
            const a = grid[j][i],
                b = grid[j][i + 1],
                c = grid[j + 1][i + 1],
                d = grid[j + 1][i];
            if ((i + j) % 2) {
                facet(a, b, d);
                facet(b, c, d);
            } else {
                facet(a, b, c);
                facet(a, c, d);
            }
        }
    const top = s.xyz.length / 3;
    // Skirts follow the actual edge samples all the way down to the crust.
    function wall(a: V, b: V) {
        s.quad([a[0], a[1], -0.002], [b[0], b[1], -0.002], b, a, sides[face], 0.83);
    }
    for (let i = 0; i < count; i++) {
        wall(grid[0][i], grid[0][i + 1]);
        wall(grid[count][i + 1], grid[count][i]);
        wall(grid[i][count], grid[i + 1][count]);
        wall(grid[i + 1][0], grid[i][0]);
    }
    const mesh = s.mesh(material, 'Terrain');
    const g = mesh.geometry,
        pos = g.getAttribute('position'),
        rgb = g.getAttribute('color');
    if (tint !== palette[face]) {
        const c = new Color(tint),
            base = new Color();
        for (let i = 0; i < rgb.count; i++) {
            base.fromBufferAttribute(rgb, i).lerp(c, 0.44);
            rgb.setXYZ(i, base.r, base.g, base.b);
        }
    }
    if (face === 4 && motion.water) {
        // Facets and walls duplicate vertices. Evaluate each wave sample only once.
        const stride = count + 1;
        const samples = grid
            .flat()
            .map(([x, y]) => ({ x: x + cx, y: y + cy, land: island(x + cx, y + cy), level: 0, foam: 0 }));
        const indices = new Int16Array(pos.count);
        for (let i = 0; i < pos.count; i++) {
            indices[i] =
                i >= top && pos.getZ(i) < 0
                    ? -1
                    : Math.round((pos.getY(i) + 0.5) * count) * stride + Math.round((pos.getX(i) + 0.5) * count);
        }
        const colors = rgb.array.slice();
        ticks.push((t) => {
            for (const point of samples) {
                const w = wave(point.x, point.y, t);
                point.level = 0.071 + config.heights[4] * w + point.land * 0.19;
                point.foam = point.land ? 0 : clamp((w - 0.76) * 4);
            }
            for (let i = 0; i < pos.count; i++) if (indices[i] >= 0) pos.setZ(i, samples[indices[i]].level);
            pos.needsUpdate = true;
            for (let i = 0; i < top; i += 3) {
                const k = samples[indices[i]].foam;
                for (let j = i; j < i + 3; j++)
                    rgb.setXYZ(j, colors[j * 3] + k * 0.68, colors[j * 3 + 1] + k * 0.53, colors[j * 3 + 2] + k * 0.23);
            }
            rgb.needsUpdate = true;
        });
    }
    if (streams.length) {
        const fire = face === 2;
        const flow = (t: number) => {
            for (const i of streams) {
                const x = cx + pos.getX(i),
                    y = cy + pos.getY(i);
                const v = 0.5 + 0.5 * cos((fire ? crater(x, y) : x) * 25 - t * 4 + sin(y * 19));
                for (let k = i; k < i + 3; k++)
                    rgb.setXYZ(
                        k,
                        fire ? 1.55 + v * 1.7 : 0.03 + v * 0.18,
                        fire ? 0.09 + 0.74 * v : 0.48 + 0.4 * v,
                        fire ? 0.008 : 0.83 + v * 0.17,
                    );
            }
            rgb.needsUpdate = true;
        };
        flow(0);
        if (fire ? motion.lava : motion.water) ticks.push(flow);
    }
    return mesh;
}

export function molten(mesh: Mesh, config: Settings, ticks: Tick[]) {
    const pos = mesh.geometry.getAttribute('position'),
        rgb = mesh.geometry.getAttribute('color');
    const flow: Tick = (time) => {
        const t = config.motion.core ? time : 0;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i),
                y = pos.getY(i),
                z = pos.getZ(i);
            const n =
                sin(8 * x + 6 * z + t + sin(y * 11 - t)) +
                cos(9 * y + 4 * x - t * 0.7 + sin(z * 7)) +
                sin(z * 13 - x * 5 + t * 0.6);
            const k = clamp(0.58 + 0.36 * n);
            const hot = exp(-((n - 1.55) ** 2) * 3);
            rgb.setXYZ(i, 0.22 + 1.8 * k, 0.012 + 0.42 * k * k + 0.46 * hot, 0.006 + 0.12 * hot);
        }
        rgb.needsUpdate = true;
    };
    flow(0, 0);
    if (config.motion.core) ticks.push(flow);
}
