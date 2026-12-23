import type { Material, Group } from 'three';
import { Shapes, random, tau, type V } from './shapes.js';
import { elevation, island, waterway, type Tick } from './terrain.js';
import type { Settings } from './settings.js';

export interface Obstacle {
    x: number;
    y: number;
    r: number;
}
export function decorate(
    root: Group,
    face: number,
    cx: number,
    cy: number,
    config: Settings,
    material: Material,
    ticks: Tick[],
) {
    const props = config.props;
    if (!props.scale) return [];
    const rng = random(config.seed + face * 2047 + cx * 137 + cy * 317);
    const s = new Shapes(),
        leaves = new Shapes();
    const blocks: Obstacle[] = [];
    const height = (x: number, y: number) => elevation(config, face, cx + x, cy + y);
    const treeScale = props.treeScale * props.scale;
    function tree(x: number, y: number, h: number, style: 'snow' | 'palm' | 'jungle') {
        const z = height(x, y) - 0.02;
        h *= treeScale;
        if (!h) return;
        s.rod([x, y, z], [x, y, z + h * 0.85], h * 0.095, h * 0.052, 0x86472a, 5);
        if (style === 'snow') {
            blocks.push({ x, y, r: h * 0.22 });
            for (let i = 0; i < 3; i++) {
                const base = z + h * (0.22 + i * 0.22),
                    r = h * (0.35 - 0.06 * i);
                leaves.rod([x, y, base], [x, y, base + 0.45 * h], r, 0, 0x23676c);
                leaves.rod([x, y, base + 0.065 * h], [x, y, base + 0.47 * h], r * 0.89, 0, 0xf1fcff);
            }
        } else if (style === 'jungle') {
            for (let i = 0; i < 3; i++) {
                const r = h * (0.23 + rng() * 0.12);
                leaves.oval(
                    x + (0.5 - rng()) * h * 0.37,
                    y + (0.5 - rng()) * h * 0.37,
                    z + h * (0.72 + i * 0.115),
                    r,
                    r,
                    r * 0.94,
                    [0x11753e, 0x29a442, 0x8bd634][i],
                );
            }
        } else {
            for (let i = 0; i < 8; i++) {
                const a = (i * tau) / 8,
                    dx = h * Math.cos(a),
                    dy = h * Math.sin(a);
                const mid: V = [x + dx * 0.26, y + dy * 0.26, z + h];
                const tip: V = [x + dx * 0.52, y + dy * 0.52, z + h * (0.71 + rng() * 0.18)];
                const base: V = [x, y, z + 0.83 * h];
                for (const side of [-1, 1]) {
                    const edge: V = [mid[0] - dy * 0.115 * side, mid[1] + dx * 0.115 * side, mid[2] - 0.06 * h];
                    leaves.tri(base, edge, mid, 0x86ca38);
                    leaves.tri(mid, edge, tip, 0x31a645);
                }
            }
            blocks.push({ x, y, r: h * 0.13 });
        }
    }
    const density = config.divisions === 8 ? 0.57 : config.divisions === 16 ? 1 : 1.3;
    if (face === 1 || face === 0) {
        for (let i = 0; i < (face ? 15 : 4) * density; i++) {
            const x = (rng() - 0.5) * 0.79,
                y = (rng() - 0.5) * 0.79;
            if (waterway(face, x + cx, y + cy) || (!face && height(x, y) > 0.21)) continue;
            tree(x, y, 0.15 + rng() * (face ? 0.24 : 0.14), face ? 'jungle' : 'snow');
        }
    }
    if (face === 4 && island(cx, cy) > 0) {
        const x = cx < 0 ? 0.11 : -0.06,
            y = cx < 0 ? -0.14 : 0.16;
        tree(x, y, 0.29, 'palm');
        tree(x + 0.09, y - 0.06, 0.19, 'palm');
    }
    if (face === 3) {
        const q = props.ruinsScale * props.scale;
        if (cx === 1 && cy === -1) {
            tree(-0.22, 0.04, 0.33, 'palm');
            tree(0.12, 0.22, 0.24, 'palm');
        }
        if (q && ((!cx && !cy) || (cx === -1 && cy === 1))) {
            const k = q * (cx === 0 ? 1 : 0.69);
            const z = height(0, 0);
            for (let i = 0; i < 11; i++) {
                const w = (11 - i) * 0.051 * k;
                s.box(0, 0, z + (i - 1) * 0.04 * k, w, w, 0.043 * k, i % 2 ? 0xe9a647 : 0xffc764);
            }
            s.rod([0, 0, z + 0.38 * k], [0, 0, z + 0.43 * k], 0.04 * k, 0, 0xffee98, 4);
            blocks.push({ x: 0, y: 0, r: 0.39 * k });
        } else if (q && (cy === 1 || (cx === -1 && cy === 0))) {
            for (let i = 0; i < 4; i++) {
                const x = (i - 1.5) * 0.18 * q,
                    y = 0.13,
                    z = height(x, y) - 0.024,
                    h = (i === 3 ? 0.125 : 0.255) * q;
                s.box(x, y, z, 0.15 * q, 0.15 * q, 0.065 * q, 0xb5773b);
                s.rod([x, y, z], [x, y, z + h], 0.053 * q, 0.042 * q, 0xffdb88, 8);
                s.box(x, y, z + h, 0.12 * q, 0.12 * q, 0.048 * q, 0xe7ad59);
                blocks.push({ x, y, r: 0.1 * q });
            }
            s.box(-0.09 * q, 0.13, height(0, 0.13) + 0.276 * q, 0.55 * q, 0.15 * q, 0.07 * q, 0xc78943);
        }
    }
    if (face === 5) {
        for (let i = 0; i < 3; i++) {
            const x = (rng() - 0.5) * 0.68,
                y = (rng() - 0.5) * 0.68,
                z = height(x, y);
            if (z < 0.18) continue;
            const r = (0.075 + rng() * 0.06) * props.rockScale * props.scale;
            for (let j = 0; j < 5; j++)
                s.rod(
                    [x, y, z + (j - 1) * r * 0.37],
                    [x, y, z + j * r * 0.37],
                    r * (1.15 - 0.08 * j),
                    r * (1.06 - 0.08 * j),
                    [0x93371d, 0xcb512b, 0xf58539, 0xbf4421, 0xffaa56][j],
                    7,
                );
        }
        const x = 0.27,
            y = -0.23,
            z = height(x, y),
            q = props.scale;
        if (z > 0.15) {
            s.rod([x, y, z - 0.02], [x, y, z + 0.18 * q], 0.022 * q, 0.02 * q, 0x498447);
            for (const sign of [-1, 1]) {
                const a: V = [x, y, z + 0.06 * q],
                    b: V = [x + sign * 0.052 * q, y, z + 0.084 * q];
                s.rod(a, b, 0.015 * q, 0.015 * q, 0x3b8a46);
                s.rod(b, [b[0], y, b[2] + 0.05 * q], 0.015 * q, 0.015 * q, 0x478641);
            }
        }
    }
    if (face !== 4)
        for (let i = 0; i < (face === 2 ? 12 : 5) * density; i++) {
            const x = (rng() - 0.5) * 0.88,
                y = (rng() - 0.5) * 0.88;
            if (waterway(face, x + cx, y + cy) || (face === 2 && Math.hypot(cx + x, cy + y) < 0.24)) continue;
            const r = (0.022 + rng() * 0.049) * props.rockScale * props.scale;
            if (!r) continue;
            if (face === 3) blocks.push({ x, y, r });
            s.oval(
                x,
                y,
                height(x, y),
                r,
                r * 0.82,
                r * (0.6 + rng()),
                [0xbad9ee, 0xaeda3d, 0x682933, 0xc78845, 0, 0x9d4826][face],
                5,
            );
        }
    if (s.xyz.length) root.add(s.mesh(material, 'Scenery'));
    if (leaves.xyz.length) {
        const canopy = leaves.mesh(material, 'Canopy');
        root.add(canopy);
        if (config.motion.wind)
            ticks.push((t) => {
                canopy.position.x = 0.009 * Math.sin(t * 1.45 + cx + cy);
            });
    }
    return blocks;
}

export function weather(
    root: Group,
    face: number,
    cx: number,
    cy: number,
    config: Settings,
    material: Material,
    ticks: Tick[],
) {
    if (!config.motion.weather) return;
    const snow = face === 0,
        fire = face === 2;
    if (!snow && !(fire && !cx && !cy) && !(face === 3 && cy === 1)) return;
    const rng = random(config.seed + cx * 82 + cy * 121 + face);
    const s = new Shapes();
    const count = snow ? config.divisions : 12;
    const particles = Array.from({ length: count }, (_, i) => {
        const start = s.xyz.length / 3;
        const r = snow ? 0.009 : fire ? (i % 3 ? 0.013 : 0.06) : 0.025;
        const shade = snow ? 0xffffff : fire ? (i % 3 ? 0xffbc2a : 0x906968) : 0xffe4a5;
        s.oval(0, 0, 0, r, r, r, shade, 4);
        return { start, end: s.xyz.length / 3, x: rng() - 0.5, y: rng() - 0.5, p: rng(), cloud: fire && i % 3 === 0 };
    });
    const mesh = s.mesh(material, snow ? 'Snowfall' : fire ? 'Plume' : 'Sand');
    mesh.frustumCulled = false;
    root.add(mesh);
    const attr = mesh.geometry.getAttribute('position');
    const animate: Tick = (t, burst) => {
        for (const item of particles) {
            const f = (item.p + t * (snow ? 0.31 : fire ? (item.cloud ? 0.4 : 0.83) : 0.28)) % 1;
            const x = fire ? -0.04 + item.x * f * 0.45 : item.x + 0.065 * Math.sin(f * 6 + t);
            const y = fire ? 0.08 + item.y * f * 0.45 : snow ? item.y : f - 0.5;
            const z = fire
                ? elevation(config, 2, -0.04, 0.08) + f * (0.33 + burst * 0.24)
                : elevation(config, face, cx + x, cy + y) + (snow ? (1 - f) * 0.48 : 0.04);
            const scale = Math.sin(Math.PI * f) * (1 + burst) * (item.cloud ? f * 1.6 : 1);
            for (let i = item.start; i < item.end; i++)
                attr.setXYZ(i, s.xyz[3 * i] * scale + x, s.xyz[3 * i + 1] * scale + y, s.xyz[3 * i + 2] * scale + z);
        }
        attr.needsUpdate = true;
    };
    animate(0, 0);
    ticks.push(animate);
}
