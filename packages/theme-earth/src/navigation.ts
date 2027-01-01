import type { CubeSnapshot } from '@arcanumcube/core';
import type { EarthNode } from './scene.js';
import { add, axes, axisAngle, dot, product, rotate, piecePose, type Quaternion } from '@arcanumcube/arcanumcube/pose';
import { dragon } from './dragon.js';
import { animal, type Species } from './animals.js';
import type { Settings } from './settings.js';
import type { Obstacle } from './scenery.js';
import { elevation, island, waterway } from './terrain.js';

interface Crossing {
    to: Tile;
    angle: number;
}
export interface Tile {
    id: number;
    color: number;
    cx: number;
    cy: number;
    land: EarthNode;
    base: EarthNode;
    blocks: Obstacle[];
    links: Map<number, Crossing>;
    target: number;
    start: number;
}

function inverse([x, y, z, w]: Quaternion): Quaternion {
    return [-x, -y, -z, w];
}
const quarter = Math.PI / 2;
function yaw(q: Quaternion) {
    return Math.round((2 * Math.atan2(q[2], q[3])) / quarter) * quarter;
}

// Build the four local exits from committed poses, including visual center rotations.
export function connect(tiles: Tile[], snapshot: CubeSnapshot, clear: boolean) {
    const up = axes[2];
    const solved = snapshot.colors.every((c, i) => c === snapshot.colors[i - (i % 9)]);
    const poses = new Map(snapshot.pieces.map((piece) => [piece.id, piecePose(piece, 1)]));
    const reference = poses.get(snapshot.pieces.find((p) => p.kind === 'corner')!.id)!.quaternion;
    const frames = tiles.map((tile) => {
        const { position: pos, quaternion: q } = poses.get(tile.id)!;
        let basis = product(q, tile.base.basis);
        if (clear) tile.target = 0;
        tile.start = tile.target;
        if (solved && !tile.cx && !tile.cy) {
            const goal = yaw(product(product(inverse(basis), reference), tile.base.basis));
            const delta = goal - tile.start;
            tile.target += Math.atan2(Math.sin(delta), Math.cos(delta));
        }
        basis = product(basis, axisAngle(up, tile.target));
        tile.links.clear();
        return { tile, pos, basis, normal: rotate(basis, up) };
    });
    for (const { tile, pos, basis, normal } of frames) {
        for (const dir of [1, -1, 2, -2]) {
            const next = add(rotate(basis, [dir % 2, Math.trunc(dir / 2), 0]), pos).map(Math.round);
            const other = frames.find(
                (f) =>
                    f.tile.color === tile.color &&
                    f.pos.every((v, i) => v === next[i]) &&
                    dot(f.normal, normal) > 0.999,
            );
            if (other) tile.links.set(dir, { to: other.tile, angle: yaw(product(inverse(other.basis), basis)) });
        }
    }
    return solved;
}

function step(tile: Tile, x: number, y: number, angle: number, fly: boolean) {
    if (Math.abs(x) > 0.5 && Math.abs(y) > 0.5) return;
    const dir = Math.abs(x) > 0.5 ? Math.sign(x) : Math.abs(y) > 0.5 ? 2 * Math.sign(y) : 0;
    if (dir) {
        const link = tile.links.get(dir);
        if (!link) return;
        x -= dir % 2;
        y -= Math.trunc(dir / 2);
        const c = Math.cos(link.angle),
            s = Math.sin(link.angle);
        [x, y] = [x * c - y * s, x * s + y * c];
        angle += link.angle;
        tile = link.to;
    }
    if (!fly) {
        const u = x + tile.cx,
            v = y + tile.cy;
        if (tile.color === 4 ? island(u, v) > 0 : waterway(tile.color, u, v)) return;
        if (tile.blocks.some((b) => Math.hypot(x - b.x, y - b.y) < b.r + 0.068)) return;
    }
    return { tile, x, y, angle };
}

export function residents(tiles: Tile[], config: Settings) {
    const movers: ((dt: number, time: number, burst: number) => void)[] = [];
    function add(
        kind: Species | 'Dragon',
        color: number,
        cx: number,
        cy: number,
        x: number,
        y: number,
        angle: number,
        speed: number,
        scarf?: number,
    ) {
        const actor = kind === 'Dragon' ? dragon(config) : animal(kind, config, scarf);
        const { root, fly } = actor;
        if (!actor.scale) return;
        const tile = tiles.find((t) => t.color === color && t.cx === cx && t.cy === cy)!;
        let state = { tile, x, y, angle };
        const phase = movers.length * 2.7;
        tile.land.add(root);
        movers.push((dt, time, burst) => {
            const t = time + phase;
            if (actor.pose(t, burst)) return;
            if (dt > 0 && (kind !== 'Camel' || Math.sin(t * 0.77) > -0.9)) {
                const a = state.angle + dt * (fly ? 0.48 : 0.11) * Math.sin(t * 1.37);
                for (const offset of [0, 0.55, -0.55, 1.1, -1.1, 1.65, -1.65, 2.3, -2.3, Math.PI]) {
                    const heading = a + offset;
                    const next = step(
                        state.tile,
                        state.x + Math.cos(heading) * dt * speed,
                        state.y + Math.sin(heading) * dt * speed,
                        heading,
                        fly,
                    );
                    if (!next) continue;
                    if (next.tile !== state.tile) next.tile.land.add(root);
                    state = next;
                    break;
                }
            }
            const { tile: home, x: px, y: py, angle: yaw } = state;
            const z = fly
                ? config.props.flightHeight + 0.055 * Math.sin(t * 2) + burst * 0.18
                : elevation(config, color, home.cx + px, home.cy + py, config.motion.water ? time : 0);
            const clearance =
                kind === 'Airplane'
                    ? 0.19
                    : kind === 'Dragon'
                      ? elevation(config, color, home.cx + px, home.cy + py)
                      : 0;
            root.position.set(px, py, z + clearance);
            root.rotation.z = yaw;
        });
    }
    add('Camel', 3, -1, -1, 0, 0, 0, 0.19);
    add('Whale', 4, -1, 0, 0, 0.09, 0, 0.32);
    add('Sailboat', 4, 1, 1, -0.24, -0.27, Math.PI, 0.16);
    add('Eagle', 5, 0, 0, -0.2, 0.18, 0.7, 0.49);
    add('Gull', 4, 0, 1, 0, 0, -1, 0.52);
    add('Gull', 4, -1, -1, 0, 0, 0.4, 0.45);
    add('Macaw', 1, -1, 1, 0, -0.25, -0.4, 0.47);
    add('Macaw', 1, 0, -1, 0.13, 0.29, 1.4, 0.51);
    add('Yeti', 0, -1, 1, 0.32, -0.23, -0.94, 0.145, 0xef3035);
    add('Yeti', 0, 1, 0, -0.04, -0.29, -1.85, 0.125, 0x6037cc);
    add('Camel', 3, 1, 0, 0, 0, 1.8, 0.17);
    add('Dragon', 2, -1, 0, 0.18, -0.13, 0.35, 0.36);
    add('Airplane', 5, 1, -1, 0.12, 0.04, 2.55, 0.56);
    return (dt: number, time: number, burst: number) => {
        for (const move of movers)
            move(config.motion.animals ? dt : 0, config.motion.animals ? time : 0, config.motion.animals ? burst : 0);
    };
}
