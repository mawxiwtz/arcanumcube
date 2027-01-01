import type { Surface } from './scene.js';
import { Shapes, clamp, linearColor } from './shapes.js';
import { palette, type Settings } from './settings.js';

import { crater, makeLand, island, wave } from './land.js';
export { elevation, river, island, waterway, wave } from './land.js';
const { cos, sin, exp } = Math;
function setColor(colors: Float32Array, i: number, r: number, g: number, b: number) {
    colors[3 * i] = r;
    colors[3 * i + 1] = g;
    colors[3 * i + 2] = b;
}
export type Tick = (time: number, celebration: number) => void;
export function landscape(config: Settings, face: number, cx: number, cy: number, ticks: Tick[], tint: number) {
    const { motion } = config;
    const s = new Shapes();
    const { streams, grid, top, count } = makeLand(config, face, cx, cy, s);
    const mesh = s.mesh('Terrain');
    const pos = mesh.mesh.positions,
        rgb = mesh.colors;
    if (tint !== palette[face]) {
        const c = linearColor(tint);
        for (let i = 0; i < rgb.length; i++) rgb[i] = 0.56 * rgb[i] + 0.44 * c[i % 3];
    }
    if (face === 4 && motion.water) {
        // Facets and walls duplicate vertices. Evaluate each wave sample only once.
        const stride = count + 1;
        const samples = grid
            .flat()
            .map(([x, y]) => ({ x: x + cx, y: y + cy, land: island(x + cx, y + cy), level: 0, foam: 0 }));
        const indices = new Int16Array(pos.length / 3);
        for (let i = 0; i < pos.length / 3; i++) {
            indices[i] =
                i >= top && pos[3 * i + 2] < 0
                    ? -1
                    : Math.round((pos[3 * i + 1] + 0.5) * count) * stride + Math.round((pos[3 * i + 0] + 0.5) * count);
        }
        const colors = rgb.slice();
        ticks.push((t) => {
            for (const point of samples) {
                const w = wave(point.x, point.y, t);
                point.level = 0.071 + config.heights[4] * w + point.land * 0.19;
                point.foam = point.land ? 0 : clamp((w - 0.76) * 4);
            }
            for (let i = 0; i < pos.length / 3; i++) if (indices[i] >= 0) pos[i * 3 + 2] = samples[indices[i]].level;

            for (let i = 0; i < top; i += 3) {
                const k = samples[indices[i]].foam;
                for (let j = i; j < i + 3; j++)
                    setColor(
                        rgb,
                        j,
                        colors[j * 3] + k * 0.68,
                        colors[j * 3 + 1] + k * 0.53,
                        colors[j * 3 + 2] + k * 0.23,
                    );
            }
            mesh.revision++;
        });
    }
    if (streams.length) {
        const fire = face === 2;
        const flow = (t: number) => {
            for (const i of streams) {
                const x = cx + pos[3 * i + 0],
                    y = cy + pos[3 * i + 1];
                const v = 0.5 + 0.5 * cos((fire ? crater(x, y) : x) * 25 - t * 4 + sin(y * 19));
                for (let k = i; k < i + 3; k++)
                    setColor(
                        rgb,
                        k,
                        fire ? 1.55 + v * 1.7 : 0.03 + v * 0.18,
                        fire ? 0.09 + 0.74 * v : 0.48 + 0.4 * v,
                        fire ? 0.008 : 0.83 + v * 0.17,
                    );
            }
            mesh.revision++;
        };
        flow(0);
        if (fire ? motion.lava : motion.water) ticks.push(flow);
    }
    return mesh;
}

export function molten(mesh: Surface, config: Settings, ticks: Tick[]) {
    const pos = mesh.mesh.positions,
        rgb = mesh.colors;
    const flow: Tick = (time) => {
        const t = config.motion.core ? time : 0;
        for (let i = 0; i < pos.length / 3; i++) {
            const x = pos[3 * i + 0],
                y = pos[3 * i + 1],
                z = pos[3 * i + 2];
            const n =
                sin(8 * x + 6 * z + t + sin(y * 11 - t)) +
                cos(9 * y + 4 * x - t * 0.7 + sin(z * 7)) +
                sin(z * 13 - x * 5 + t * 0.6);
            const k = clamp(0.58 + 0.36 * n);
            const hot = exp(-((n - 1.55) ** 2) * 3);
            setColor(rgb, i, 0.22 + 1.8 * k, 0.012 + 0.42 * k * k + 0.46 * hot, 0.006 + 0.12 * hot);
        }
        mesh.revision++;
    };
    flow(0, 0);
    if (config.motion.core) ticks.push(flow);
}
