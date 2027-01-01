import { FACES, getStickerIndex, getStickerLocation, type Piece, type CubeSnapshot } from '@arcanumcube/core';
import type { ModelContext, RenderFrame } from '@arcanumcube/arcanumcube/plugin';
import { createRoundedBoxMesh, createPlaneMesh } from '@arcanumcube/arcanumcube/geometry';
import { add, scale, basisQuaternion, rotate, dot } from '@arcanumcube/arcanumcube/pose';
import { Surface, EarthNode } from './scene.js';
import { palette, type Settings } from './settings.js';
import { connect, residents, type Tile } from './navigation.js';
import { decorate, weather } from './scenery.js';
import { Shapes, clamp, type V } from './shapes.js';
import { landscape, molten, type Tick } from './terrain.js';

const createFaces = () =>
    FACES.map((_, i) => {
        const point = (n: number) => getStickerLocation(i * 9 + n).position;
        const normal = point(4);
        const offset = scale(normal, -1);
        return { normal, rotation: basisQuaternion([add(point(5), offset), add(point(1), offset), normal]) };
    });

function interior(faces: ReturnType<typeof createFaces>, piece: Piece, crust: number) {
    const home = piece.home;
    const bands = new Shapes();
    for (const { normal, rotation } of faces) {
        if (dot(normal, home) > 0) continue;
        const point = (i: number, j: number): V => [...rotate(rotation, [i / 10 - 0.5, j / 10 - 0.5, 0.5])];
        for (let i = 0; i < 10; i++)
            for (let j = 0; j < 10; j++) {
                const [x, y, z] = add(point(i + 0.5, j + 0.5), home);
                const depth =
                    Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) + 0.031 * Math.sin(x * 17 + y * 13 + z * 12);
                const rim = i === 0 || i === 9 || j === 0 || j === 9;
                const tint =
                    depth < 0.56
                        ? 0xffcc49
                        : depth < 0.77
                          ? 0xff741c
                          : depth < 1
                            ? 0xe03512
                            : depth < 1.16
                              ? 0xb52715
                              : depth < 1.36
                                ? 0x692429
                                : crust;
                bands.quad(
                    point(i, j),
                    point(i + 1, j),
                    point(i + 1, j + 1),
                    point(i, j + 1),
                    rim && depth > 1.31 ? 0xff350e : tint,
                    0.91 + 0.09 * Math.sin(i * 8 + j * 11),
                );
            }
    }
    return bands.mesh('Mantle', true);
}

export function createWorld(config: Settings, { skin, dimensions }: ModelContext, snapshot: CubeSnapshot) {
    const faces = createFaces(),
        size = dimensions?.body?.size ?? config.size;
    const { motion } = config;
    const continuous = motion.enabled && motion.speed > 0;
    const pieces = new Map<number, EarthNode>();
    const plane = createPlaneMesh({ width: 1, height: 1 });
    const ticks: Tick[] = [];
    const tiles: Tile[] = [];
    for (const piece of snapshot.pieces) {
        const group = new EarthNode();
        pieces.set(piece.id, group);
        let body: Surface;
        if (piece.kind === 'axis') {
            const data = createRoundedBoxMesh({
                width: 0.99,
                height: 0.99,
                depth: 0.99,
                radius: 0,
                grid: [14, 14, 14],
            });
            body = new Surface('Magma', data, new Float32Array(data.positions.length), true);
            molten(body, config, ticks);
        } else body = interior(faces, piece, skin?.bodyColor ?? 0x82442e);
        body.scale.setScalar(size);
        group.add(body);
        for (const { color } of piece.stickers) {
            const index = getStickerIndex(piece.home, FACES[color]);
            const cx = (index % 3) - 1,
                cy = 1 - Math.floor((index % 9) / 3);
            const { normal, rotation } = faces[color];

            const base = new EarthNode(),
                land = new EarthNode('Earth ' + index);
            base.position.set(...scale(normal, size / 2));
            base.basis = rotation;
            base.scale.setScalar(size);
            group.add(base);
            const proxy = new Surface('Pick ' + index, plane, new Float32Array(0));
            proxy.color = color;
            proxy.pickOnly = true;
            base.add(proxy);
            base.add(land);
            const surface = landscape(config, color, cx, cy, ticks, skin?.stickerColors[color] ?? palette[color]);
            land.add(surface);
            surface.color = color;
            const blocks = decorate(land, color, cx, cy, config, ticks);
            weather(land, color, cx, cy, config, ticks);
            tiles.push({
                id: piece.id,
                color,
                cx,
                cy,
                base,
                land,
                blocks,
                links: new Map(),
                target: 0,
                start: 0,
            });
        }
    }
    const move = residents(tiles, config);
    const centers = tiles.filter((t) => !t.cx && !t.cy);
    let previous = snapshot;
    connect(tiles, snapshot, true);
    for (const tile of centers) tile.land.rotation.z = tile.target;
    move(0, 0, 0);
    let last: number | undefined,
        solvedAt = -Infinity;

    let heat = 1;
    return {
        pieces,
        continuous,
        get heat() {
            return heat;
        },
        update(next: CubeSnapshot, frame: RenderFrame) {
            const { timeMs, turn, reset, change } = frame;
            if (previous !== next) {
                const clear = change?.kind === 'reset' || change?.kind === 'load';
                const solved = connect(tiles, next, clear);
                solvedAt = continuous && solved && !clear ? timeMs : -Infinity;
                previous = next;
            }
            if (turn || reset) solvedAt = -Infinity;
            const elapsed = timeMs - solvedAt;
            const progress = motion.centerCorrectionMs ? clamp(elapsed / motion.centerCorrectionMs) : 1;
            const u = clamp((progress - 0.2) / 0.6);
            for (const tile of centers) {
                const delta = tile.target - tile.start;
                tile.land.rotation.z = (tile.start + delta * u * u * (3 - 2 * u)) * (1 - (reset?.progress ?? 0));
                tile.land.position.z =
                    Math.abs(delta) > 0.001 ? 0.045 * clamp(Math.min(progress, 1 - progress) * 5) : 0;
            }
            if (!continuous) return;
            const time = timeMs * 0.001 * motion.speed;
            const dt = clamp((time - (last ?? time)) * 10) / 10;
            last = time;
            const burst = Math.sin(Math.PI * clamp(elapsed / 2400));
            heat = motion.core
                ? 1 +
                  0.09 * Math.sin(time * 1.7) +
                  2.3 * Math.sin(Math.PI * (reset?.progress ?? 0)) +
                  0.45 * Math.abs(Math.sin(2 * (turn?.radians ?? 0)))
                : 1;

            for (const tick of ticks) tick(time, burst);
            move(turn || reset || progress < 1 ? 0 : dt, time, burst);
        },
    };
}
