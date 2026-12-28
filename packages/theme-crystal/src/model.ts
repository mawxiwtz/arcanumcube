import { createBoxMesh, createRectangleMesh } from '@arcanumcube/arcanumcube/geometry';
import type { ModelPlugin, Skin } from '@arcanumcube/arcanumcube/plugin';
import {
    createModelRegistry,
    loadSurfaceEnvironment,
    reflectionEnvironmentUrl,
    toThreeGeometry,
} from '@arcanumcube/arcanumcube/view';
import type { ThreeCubeModel } from '@arcanumcube/arcanumcube/view';
import { FACES, getFaceNormal } from '@arcanumcube/core';
import {
    Box3,
    BoxGeometry,
    Color,
    DataTexture,
    FloatType,
    Group,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    RGBAFormat,
    Vector3,
} from 'three';
import { createOptics } from './optics.js';
import { half, bevel, tintHalf, corner } from './shape.js';

export const defaultColors: Skin['stickerColors'] = [0xffffff, 0x20ab60, 0xe63842, 0xffd849, 0x387cf5, 0xff882f];

// Each row stores a model-space bounding box, three rows of the inverse
// transform, the signed sticker axes and RGB optical depths at normal incidence.
const stride = 9 * 4;
export function absorption(hex: number, density: number) {
    const { r, g, b } = new Color(hex);
    const peak = Math.max(0.42, r, g, b);
    return [r, g, b].map((channel) => -Math.log(0.08 + 0.92 * (channel / peak)) * density);
}

export function crystalModel(
    ior: number,
    density: number,
    clarity: number,
    capture: boolean,
): ModelPlugin<ThreeCubeModel> {
    return {
        id: 'crystal',
        kind: 'model',
        apiVersion: 1,
        format: 'three',
        async prepare({ skin, signal, features, wireframe }) {
            signal.throwIfAborted();
            const colors = skin?.stickerColors ?? defaultColors;
            const gpu = features?.includes('compute') ?? false;
            const data = new Float32Array(stride * 27);
            const poses = new DataTexture(data, 9, 27, RGBAFormat, FloatType);
            const root = new Group();

            const { groups, pickables, addPiece, register, hits } = createModelRegistry(root);
            const environment = wireframe
                ? undefined
                : await loadSurfaceEnvironment(signal, skin?.body?.envMapUrl || reflectionEnvironmentUrl);
            let optics: Awaited<ReturnType<typeof createOptics>> | undefined;
            try {
                if (environment?.body) {
                    optics = await createOptics(
                        root,
                        poses,
                        environment.body,
                        gpu,
                        ior,
                        clarity,
                        skin?.body?.envMapIntensity ?? 1,
                        capture,
                    );
                    signal.throwIfAborted();
                }
            } catch (error) {
                optics?.dispose();
                environment?.dispose();
                poses.dispose();
                throw error;
            }
            const hull = new BoxGeometry();
            const volume = optics && new Mesh(hull, optics.material);
            if (volume && optics) {
                volume.onBeforeRender = optics.prepare;
                root.add(volume);
            }
            // Interaction proxies never enter the optical pass. A small bias
            // makes the face label win a raycast against the flat proxy.
            const proxy = new MeshBasicMaterial({ visible: Boolean(wireframe) });
            const body = toThreeGeometry(
                createBoxMesh({
                    width: 2 * half,
                    height: 2 * half,
                    depth: 2 * half,
                    bevelRadius: bevel,
                    sharedVertices: true,
                }),
            );
            const plate = toThreeGeometry(
                createRectangleMesh({ width: 2 * tintHalf, height: 2 * tintHalf, cornerRadius: corner }),
            );
            const axis = new BoxGeometry(1, 0.38, 0.38);
            const bounds = new Box3();
            const box = new Box3();
            const matrix = new Matrix4();
            const inverse = new Matrix4();
            const front = new Vector3(0, 0, 1);
            let disposed = false;
            return {
                build(snapshot) {
                    signal.throwIfAborted();
                    if (disposed || groups.size) throw new Error('Crystal builder can only build once');
                    for (const piece of snapshot.pieces) {
                        const group = addPiece(piece.id);
                        const offset = piece.id * stride;
                        data.set(piece.home, offset + 20);
                        if (piece.kind === 'axis') {
                            if (wireframe)
                                for (let i = 0; i < 3; i++) {
                                    const bar = new Mesh(axis, proxy);
                                    if (i === 1) bar.rotation.z = Math.PI / 2;
                                    if (i === 2) bar.rotation.y = Math.PI / 2;
                                    group.add(bar);
                                }
                            continue;
                        }
                        const mesh = new Mesh(body, proxy);
                        group.add(mesh);
                        register(mesh, { pieceId: piece.id });
                        for (const { color } of piece.stickers) {
                            const normal = new Vector3(...getFaceNormal(FACES[color]));
                            const sticker = new Mesh(plate, proxy);
                            sticker.quaternion.setFromUnitVectors(front, normal);
                            sticker.position.copy(normal).multiplyScalar(half + 0.00001);
                            group.add(sticker);
                            register(sticker, { pieceId: piece.id, color });
                            const index = normal.x ? 0 : normal.y ? 1 : 2;
                            data.set(absorption(colors[color], density), offset + 24 + 4 * index);
                        }
                    }
                    return {
                        root,
                        groups,
                        pickables,
                        getHit: (object) => hits.get(object),
                        wireframeEdgeThreshold: 1,
                        update({ getPieceMatrix, frame, pieceSpacing, snapshot }) {
                            if (!volume || !optics || !getPieceMatrix) return;
                            const { turn, reset, effects } = frame;
                            // Arbitrary piece transforms or overlapping cells require the general search.
                            const regular = !reset && !effects.size && pieceSpacing > 1;
                            optics.grid.set(regular ? pieceSpacing : 0, 1, 0, 2);
                            optics.turnAxis.setScalar(0);
                            if (regular) {
                                if (turn) {
                                    optics.grid.set(
                                        pieceSpacing,
                                        Math.cos(turn.radians),
                                        -Math.sin(turn.radians),
                                        turn.layer,
                                    );
                                    optics.turnAxis.setComponent(turn.axis, 1);
                                }
                                // The unused W of the lower bound maps a cell to its current piece.
                                // The turning slice is traversed in its own unrotated coordinates.
                                for (const {
                                    id,
                                    position: [x, y, z],
                                } of snapshot.pieces) {
                                    data[(13 + x + 3 * y + 9 * z) * stride + 3] = id;
                                }
                            }
                            bounds.makeEmpty();
                            for (const id of groups.keys()) {
                                if (!getPieceMatrix(id, matrix)) continue;
                                const offset = id * stride;
                                box.min.setScalar(-0.501);
                                box.max.setScalar(0.501);
                                box.applyMatrix4(matrix);
                                bounds.union(box);
                                box.min.toArray(data, offset);
                                box.max.toArray(data, offset + 4);
                                const rows = inverse.copy(matrix).invert().transpose().elements;
                                for (let i = 0; i < 12; i++) data[offset + 8 + i] = rows[i];
                            }
                            bounds.getSize(volume.scale);
                            bounds.getCenter(volume.position);
                            poses.needsUpdate = true;
                        },
                    };
                },
                dispose() {
                    if (disposed) return;
                    disposed = true;
                    root.removeFromParent().clear();
                    hits.clear();
                    groups.clear();
                    pickables.length = 0;
                    for (const resource of [hull, body, plate, axis, proxy, poses, optics, environment])
                        resource?.dispose();
                },
            };
        },
    };
}
