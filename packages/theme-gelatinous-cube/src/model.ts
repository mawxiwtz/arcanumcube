import { createModelRegistry } from '@arcanumcube/arcanumcube/three';
import { Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { BufferGeometry, Material, Texture } from 'three';
import { FACES, getFaceNormal } from '@arcanumcube/core';
import type { Color, CubeSnapshot, Piece } from '@arcanumcube/core';
import type { CubeGeometryOptions, ModelBuilder, Skin, SurfaceMaterial } from '@arcanumcube/arcanumcube/plugin';
export { loadSurfaceEnvironment } from '@arcanumcube/arcanumcube/three';
import type {
    SurfaceEnvironment,
    ThreeCubeModel,
    ThreeModelFrame,
    ThreeModelHit,
} from '@arcanumcube/arcanumcube/three';
import { adhesionConstraints, createLattice, defaultHalfSize } from './lattice.js';
import type { resolveOptions } from './options.js';
import { bindLattice, createBodyGeometry, createStickerGeometry, placeStickerGeometry } from './rendering.js';
import type { createGelMaterial } from './gpu-material.js';
import type { createSolver } from './solver.js';
import { createCpuSolver } from './cpu-solver.js';
import { createCpuMeshUpdater } from './cpu-mesh.js';
import { solverStep } from './solver-settings.js';

type Settings = ReturnType<typeof resolveOptions>;
const stepMs = solverStep * 1000;
interface GpuPipeline {
    readonly createSolver: typeof createSolver;
    readonly createGelMaterial: typeof createGelMaterial;
}

export function createGelatinousModel(
    settings: Settings,
    skin: Skin | undefined,
    dimensions: CubeGeometryOptions | undefined,
    signal: AbortSignal,
    gpu?: GpuPipeline,
    environment?: SurfaceEnvironment,
): ModelBuilder<ThreeCubeModel> {
    const geometries: BufferGeometry[] = [];
    const materials: Material[] = [];
    const root = new Group();
    let solver: ReturnType<typeof createSolver> | undefined;
    let built = false;
    let disposed = false;

    return {
        build(snapshot) {
            if (built || disposed) throw new Error('Gelatinous Cube model can only build once');
            signal.throwIfAborted();
            built = true;
            const { physics, interaction, material } = settings;
            const { resolution } = physics;
            const halfSize = dimensions?.body?.size === undefined ? defaultHalfSize : dimensions.body.size / 2;
            const bodyBevel = Math.min(halfSize, dimensions?.body?.bevelRadius ?? 0.065);
            const stickerSize = dimensions?.sticker?.size ?? 0.79;
            const stickerCorner = dimensions?.sticker?.cornerRadius ?? 0;
            if (stickerCorner > stickerSize / 2) throw new RangeError('Invalid geometry.sticker.cornerRadius');
            const stickerBevel = dimensions?.sticker?.bevelRadius ?? 0;
            const stickerThickness = dimensions?.sticker?.thickness ?? (stickerBevel > 0 ? 0.025 : 0);
            const { pieces } = snapshot;
            const lattice = createLattice(
                resolution,
                pieces.length,
                physics.stiffness,
                physics.volumePreservation,
                halfSize,
            );
            const count = pieces.length * lattice.nodes.length;
            const gpuSolver = (solver = gpu?.createSolver(
                count,
                pieces.length,
                lattice.constraints,
                physics,
                interaction,
            ));
            const state = gpuSolver ?? createCpuSolver(count, pieces.length, lattice.constraints, physics, interaction);
            const cpuMeshes = gpuSolver ? undefined : createCpuMeshUpdater(resolution, count, halfSize);
            const meshResolution = gpuSolver ? resolution : Math.min(resolution, 2);

            function createMaterial(
                color: number,
                baseOpacity: number,
                emissiveIntensity: number,
                options?: SurfaceMaterial,
                envMap?: Texture | null,
            ) {
                const opacity = options?.opacity ?? baseOpacity;
                const roughness = options?.roughness ?? skin?.roughness ?? material.roughness;
                const metalness = options?.metalness ?? skin?.metalness ?? 0;
                const envMapIntensity = options?.envMapIntensity ?? 1;
                const surface =
                    gpu && gpuSolver
                        ? gpu.createGelMaterial(
                              gpuSolver,
                              resolution,
                              color,
                              roughness,
                              opacity,
                              emissiveIntensity,
                              metalness,
                              halfSize,
                              envMap,
                              envMapIntensity,
                          )
                        : new MeshStandardMaterial({
                              color,
                              roughness,
                              metalness,
                              opacity,
                              envMap: envMap ?? null,
                              envMapIntensity,
                              emissive: color,
                              emissiveIntensity,
                              transparent: opacity < 1,
                              depthWrite: opacity === 1,
                          });
                materials.push(surface);
                return surface;
            }

            const palette = skin?.stickerColors ?? [0xf5f5ee, 0x20ab60, 0xe63842, 0xffd849, 0x387cf5, 0xff882f];
            const body = createMaterial(
                skin?.bodyColor ?? material.color,
                material.opacity,
                0.09,
                skin?.body,
                environment?.body,
            );
            const stickers = palette.map((color) =>
                createMaterial(color, material.stickerOpacity, 0.06, skin?.sticker, environment?.sticker),
            );

            const { groups, pickables, hits, register, addPiece } = createModelRegistry(root);
            const appearanceTargets = new Map<Mesh, ThreeModelHit>();
            function add(group: Group, geometry: BufferGeometry, surface: Material, piece: Piece, color?: Color) {
                const mesh = new Mesh(geometry, surface);
                mesh.frustumCulled = false;
                group.add(mesh);
                geometries.push(geometry);
                const rest = cpuMeshes?.bind(geometry);
                if (rest) {
                    geometries.push(rest);
                    mesh.raycast = (raycaster, intersections) => {
                        mesh.geometry = rest;
                        try {
                            Mesh.prototype.raycast.call(mesh, raycaster, intersections);
                        } finally {
                            mesh.geometry = geometry;
                        }
                    };
                }
                if (piece.kind !== 'axis') {
                    register(mesh, { pieceId: piece.id, color });
                } else {
                    appearanceTargets.set(mesh, { pieceId: piece.id });
                }
            }
            // Build each shape once. Lattice bindings and CPU deformation belong to each mesh.
            const bodyGeometry = createBodyGeometry(meshResolution, halfSize, bodyBevel);
            geometries.push(bodyGeometry);
            const stickerGeometry = createStickerGeometry(
                meshResolution,
                stickerSize,
                stickerThickness,
                stickerBevel,
                stickerCorner,
            );
            geometries.push(stickerGeometry);
            const stickerGeometries = FACES.map((face) => {
                const geometry = placeStickerGeometry(
                    stickerGeometry.clone(),
                    new Vector3(...getFaceNormal(face)),
                    halfSize,
                    stickerThickness,
                );
                geometries.push(geometry);
                return geometry;
            });
            const firstMeshGeometry = geometries.length;
            for (const [slot, piece] of pieces.entries()) {
                const group = addPiece(piece.id);
                add(group, bindLattice(bodyGeometry.clone(), resolution, slot, halfSize), body, piece);
                for (const { color } of piece.stickers) {
                    const geometry = stickerGeometries[color].clone();
                    add(group, bindLattice(geometry, resolution, slot, halfSize), stickers[color], piece, color);
                }
            }
            // The scene geometry owns the storage allocations for renderer cleanup.
            gpuSolver?.buffers.forEach((buffer, index) =>
                geometries[firstMeshGeometry].setAttribute(`gelStorage${index}`, buffer),
            );

            const point = new Vector3();
            const direction = new Vector3();
            const inverse = new Matrix4();
            const pose = new Matrix4();
            let previous: CubeSnapshot | undefined;
            let cut = '';
            let lastTime: number | undefined;
            let accumulator = 0;
            let settleAt = 0;
            let settled = false;

            function update({
                snapshot,
                frame,
                contacts,
                compute,
                pieceSpacing,
                getPieceMatrix,
            }: ThreeModelFrame): void {
                const { turn, timeMs, change, reset: transition } = frame;
                const active = Boolean(
                    transition || turn || contacts.length || frame.effects.size || previous !== snapshot,
                );
                if (active) settleAt = timeMs + 1250;
                const awake = active || timeMs < settleAt;
                if (!awake && settled) {
                    lastTime = timeMs;
                    return;
                }
                const reset = Boolean(
                    transition ||
                    lastTime === undefined ||
                    change?.kind === 'reset' ||
                    change?.kind === 'load' ||
                    !awake,
                );
                settled = !awake;
                const nextCut = transition ? 'reset' : turn?.pastCommitThreshold ? `${turn.axis}:${turn.layer}` : '';
                if (previous !== snapshot || cut !== nextCut) {
                    const current = new Map(snapshot.pieces.map((piece) => [piece.id, piece]));
                    state.updateConstraints(
                        transition
                            ? []
                            : adhesionConstraints(
                                  pieces.map(({ id }) => current.get(id)!),
                                  lattice,
                                  physics.adhesion,
                                  turn,
                                  pieceSpacing,
                              ),
                    );
                    previous = snapshot;
                    cut = nextCut;
                }

                for (const [slot, { id }] of pieces.entries()) {
                    const group = groups.get(id)!;
                    group.updateMatrix();
                    if (!getPieceMatrix?.(id, pose)) pose.copy(group.matrix);
                    inverse.copy(pose).invert();
                    state.poses.array.set(inverse.elements, slot * 16);
                    for (const [i, node] of lattice.nodes.entries()) {
                        point.set(...node).applyMatrix4(pose);
                        const index = slot * lattice.nodes.length + i;
                        state.goal.setXYZW(index, point.x, point.y, point.z, 0);
                    }
                }
                state.goal.needsUpdate = true;
                state.poses.needsUpdate = true;

                const contact = contacts[0];
                const group = contact && groups.get(contact.pieceId);
                if (contact && group && !reset) {
                    if (!getPieceMatrix?.(contact.pieceId, pose)) pose.copy(group.matrix);
                    point.set(...contact.position).applyMatrix4(pose);
                    direction.set(...contact.normal).transformDirection(pose);
                    const pressure = contact.pointerType === 'mouse' ? interaction.mousePressure : contact.pressure;
                    state.contact.set(point.x, point.y, point.z, pressure * interaction.pressDepth);
                    state.normal.set(direction.x, direction.y, direction.z, 0);
                } else {
                    state.contact.set(0, 0, 0, 0);
                }
                if (reset) {
                    state.position.array.set(state.goal.array);
                    state.position.needsUpdate = true;
                    state.velocity.array.fill(0);
                    state.velocity.needsUpdate = true;
                    accumulator = transition ? 0 : stepMs;
                } else {
                    accumulator = Math.min(stepMs * 4, accumulator + Math.max(0, timeMs - lastTime!));
                }
                lastTime = timeMs;
                while (accumulator >= stepMs) {
                    state.advance(compute);
                    accumulator -= stepMs;
                }
                cpuMeshes?.update(state.position.array, state.poses.array);
            }

            return {
                root,
                groups,
                pickables,
                appearanceTargets,
                getHit: (object) => hits.get(object),
                get continuous() {
                    return !settled;
                },
                update,
            };
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            root.removeFromParent().clear();
            solver?.dispose();
            for (const geometry of geometries) geometry.dispose();
            for (const material of materials) material.dispose();
            environment?.dispose();
        },
    };
}
