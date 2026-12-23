import {
    Box3,
    BoxGeometry,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    Quaternion,
    Vector3,
    type Object3D,
    type BufferGeometry,
} from 'three';
import { FACES, getStickerIndex, getStickerLocation, type Piece } from '@arcanumcube/core';
import type { ModelPlugin } from '@arcanumcube/arcanumcube/plugin';
import { createModelRegistry, type ThreeCubeModel, type ThreeModelHit } from '@arcanumcube/arcanumcube/view';
import { palette, type Settings } from './settings.js';
import { connect, residents, type Tile } from './navigation.js';
import { decorate, weather } from './scenery.js';
import { Shapes, clamp, type V } from './shapes.js';
import { landscape, molten, type Tick } from './terrain.js';

const createFaces = () =>
    FACES.map((_, i) => {
        const point = (n: number) => new Vector3(...getStickerLocation(i * 9 + n).position);
        const normal = point(4);
        const basis = new Matrix4().makeBasis(point(5).sub(normal), point(1).sub(normal), normal);
        return { normal, rotation: new Quaternion().setFromRotationMatrix(basis) };
    });

function interior(faces: ReturnType<typeof createFaces>, piece: Piece, material: MeshBasicMaterial, crust: number) {
    const home = new Vector3(...piece.home);
    const bands = new Shapes();
    for (const { normal, rotation } of faces) {
        if (normal.dot(home) > 0) continue;
        const point = (i: number, j: number): V =>
            new Vector3(i / 10 - 0.5, j / 10 - 0.5, 0.5).applyQuaternion(rotation).toArray();
        for (let i = 0; i < 10; i++)
            for (let j = 0; j < 10; j++) {
                const p = new Vector3(...point(i + 0.5, j + 0.5)).add(home);
                const depth =
                    Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) +
                    0.031 * Math.sin(p.x * 17 + p.y * 13 + p.z * 12);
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
    return bands.mesh(material, 'Mantle');
}

export function createEarthModel(config: Settings): ModelPlugin<ThreeCubeModel> {
    return {
        kind: 'model',
        apiVersion: 1,
        id: 'earth',
        format: 'three',
        prepare({ skin, dimensions, pieceSpacing }) {
            const faces = createFaces();
            const size = dimensions?.body?.size ?? config.size;
            const matte = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.89 });
            const hot = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
            const invisible = new MeshBasicMaterial({ visible: false });
            const plane = new PlaneGeometry();
            const resources = new Set<BufferGeometry>([plane]);
            const { motion } = config;
            const continuous = motion.enabled && motion.speed > 0;
            return {
                build(snapshot) {
                    const root = new Group();
                    const { groups, pickables, hits, addPiece, register } = createModelRegistry(root);
                    const appearanceTargets = new Map<Object3D, ThreeModelHit>();
                    const ticks: Tick[] = [];
                    const tiles: Tile[] = [];
                    for (const piece of snapshot.pieces) {
                        const group = addPiece(piece.id);
                        let body: Mesh;
                        if (piece.kind === 'axis') {
                            const geometry = new BoxGeometry(0.99, 0.99, 0.99, 14, 14, 14);
                            geometry.setAttribute(
                                'color',
                                new Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3),
                            );
                            body = new Mesh(geometry, hot);
                            body.name = 'Magma';
                            molten(body, config, ticks);
                        } else body = interior(faces, piece, hot, skin?.bodyColor ?? 0x82442e);
                        body.scale.setScalar(size);
                        group.add(body);
                        appearanceTargets.set(body, { pieceId: piece.id });
                        for (const { color } of piece.stickers) {
                            const index = getStickerIndex(piece.home, FACES[color]);
                            const cx = (index % 3) - 1,
                                cy = 1 - Math.floor((index % 9) / 3);
                            const { normal, rotation } = faces[color];
                            const base = new Group(),
                                land = new Group();
                            base.position.copy(normal).multiplyScalar(size / 2);
                            base.quaternion.copy(rotation);
                            base.scale.setScalar(size);
                            group.add(base);
                            const proxy = new Mesh(plane, invisible);
                            proxy.name = 'Pick ' + index;
                            const hit = { pieceId: piece.id, color };
                            register(proxy, hit);
                            base.add(proxy, land);
                            land.name = 'Earth ' + index;
                            const surface = landscape(
                                config,
                                color,
                                cx,
                                cy,
                                matte,
                                ticks,
                                skin?.stickerColors[color] ?? palette[color],
                            );
                            land.add(surface);
                            appearanceTargets.set(surface, hit);
                            const blocks = decorate(land, color, cx, cy, config, matte, ticks);
                            weather(land, color, cx, cy, config, matte, ticks);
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
                    const move = residents(tiles, config, matte);
                    root.traverse((o) => {
                        if (o instanceof Mesh) resources.add(o.geometry);
                    });
                    const centers = tiles.filter((t) => !t.cx && !t.cy);
                    let previous = snapshot;
                    connect(tiles, snapshot, true);
                    for (const tile of centers) tile.land.rotation.z = tile.target;
                    move(0, 0, 0);
                    let last: number | undefined,
                        solvedAt = -Infinity;
                    const extent = 2 * (pieceSpacing ?? config.spacing) + size;
                    return {
                        root,
                        groups,
                        pickables,
                        getHit: (o) => hits.get(o),
                        appearanceTargets,
                        continuous,
                        interactionBounds: new Box3().setFromCenterAndSize(
                            new Vector3(),
                            new Vector3().setScalar(extent),
                        ),
                        update({ snapshot: next, frame }) {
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
                                tile.land.rotation.z =
                                    (tile.start + delta * u * u * (3 - 2 * u)) * (1 - (reset?.progress ?? 0));
                                tile.land.position.z =
                                    Math.abs(delta) > 0.001 ? 0.045 * clamp(Math.min(progress, 1 - progress) * 5) : 0;
                            }
                            if (!continuous) return;
                            const time = timeMs * 0.001 * motion.speed;
                            const dt = clamp((time - (last ?? time)) * 10) / 10;
                            last = time;
                            const burst = Math.sin(Math.PI * clamp(elapsed / 2400));
                            const heat = motion.core
                                ? 1 +
                                  0.09 * Math.sin(time * 1.7) +
                                  2.3 * Math.sin(Math.PI * (reset?.progress ?? 0)) +
                                  0.45 * Math.abs(Math.sin(2 * (turn?.radians ?? 0)))
                                : 1;
                            hot.color.setScalar(heat);
                            for (const tick of ticks) tick(time, burst);
                            move(turn || reset || progress < 1 ? 0 : dt, time, burst);
                        },
                    };
                },
                dispose() {
                    for (const item of resources) item.dispose();
                    resources.clear();
                    matte.dispose();
                    hot.dispose();
                    invisible.dispose();
                },
            };
        },
    };
}
