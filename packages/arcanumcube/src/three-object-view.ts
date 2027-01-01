import { ThreeCubeView } from './cube-view.js';
import { Box3, Group, Matrix4, Vector3 } from 'three';
import type { Camera, Mesh, Object3D } from 'three';
import type { CubeSnapshot, Piece } from '@arcanumcube/core';
import type { ModelBuilder, ModelContext, RenderFrame, RendererContext } from './plugin.js';
import { defaultModel } from './lazy-default-model.js';
import { createWireframe } from './three-wireframe.js';
import { mountThreeEffects } from './three-scene-effects.js';
import { createMaterialEffects } from './three-effects.js';
import { createGroupPose, createPoseEffects } from './three-pose.js';
import type { ThreeCubeModel } from './three-model.js';
import { defaultPieceSpacing } from './appearance-options.js';
import type { ThreeCompute } from './three-effect-context.js';

export class ArcanumCubeObject extends Group {}

export function createThreeObjectView(
    root: ArcanumCubeObject,
    compute?: ThreeCompute,
    canvas?: HTMLCanvasElement,
    camera?: Camera,
) {
    const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
    const presentation = new Group();
    const pivot = new Group();
    const bounds = new Box3();
    const applyEffects = createPoseEffects();
    let pieceSpacing = defaultPieceSpacing;
    let setPose = createGroupPose(pieceSpacing, applyEffects);
    let wasResetting = false;
    const pieces = new Map<number, Piece>();
    const indices = new Map<number, number>();
    const previousEffects = new Set<number>();
    const layers = new Map<string, Set<number>>();
    const originalParents = new Map<Group, Object3D>();
    const inverse = new Matrix4();
    let model: ThreeCubeModel | undefined;
    let snapshot: CubeSnapshot | undefined;
    let mounted: Awaited<ReturnType<typeof mountThreeEffects>> | undefined;
    let activeLayer: string | undefined;
    let hadCubeEffects = false;

    function indexPiece(piece: Piece, add: boolean): void {
        piece.position.forEach((layer, axis) => {
            const key = `${axis}:${layer}`;
            let ids = layers.get(key);
            if (!ids) layers.set(key, (ids = new Set()));
            if (add) ids.add(piece.id);
            else ids.delete(piece.id);
        });
    }

    function clearPivot(): void {
        for (const [group, parent] of originalParents) parent.add(group);
        originalParents.clear();
        pivot.removeFromParent();
        pivot.quaternion.identity();
        activeLayer = undefined;
    }

    function render(
        next: CubeSnapshot,
        frame: RenderFrame,
        builder: ModelBuilder<ThreeCubeModel>,
        materials: ReturnType<typeof createMaterialEffects>,
        wireframe: Awaited<ReturnType<typeof createWireframe>>,
    ): void {
        if (!model) {
            model = builder.build(next);
            wireframe?.apply(model.root, model.wireframeEdgeThreshold);
            root.add(presentation);
            presentation.add(model.root);
            mounted?.attach(model);
        }
        const dirty = new Set(previousEffects);
        if (frame.reset || wasResetting) {
            for (const id of model.groups.keys()) dirty.add(id);
        }
        wasResetting = Boolean(frame.reset);
        const change = frame.change;
        if (snapshot !== next) {
            if (!snapshot || change?.kind === 'batch' || change?.kind === 'reset' || change?.kind === 'load') {
                indices.clear();
                pieces.clear();
                layers.clear();
                next.pieces.forEach((piece, index) => {
                    indices.set(piece.id, index);
                    pieces.set(piece.id, piece);
                    indexPiece(piece, true);
                    dirty.add(piece.id);
                });
            } else if (change?.kind === 'turn') {
                const ids = [...(layers.get(`${change.axis}:${change.layer}`) ?? [])];
                for (const id of ids) {
                    indexPiece(pieces.get(id)!, false);
                    const piece = next.pieces[indices.get(id)!];
                    pieces.set(id, piece);
                    indexPiece(piece, true);
                    dirty.add(id);
                }
            }
        }
        previousEffects.clear();
        for (const id of frame.effects.keys()) {
            dirty.add(id);
            previousEffects.add(id);
        }
        const turn = frame.turn;
        const layer = turn && `${turn.axis}:${turn.layer}`;
        if (layer !== activeLayer) {
            clearPivot();
            if (layer) {
                activeLayer = layer;
                model.root.add(pivot);
                for (const id of layers.get(layer) ?? []) {
                    const group = model.groups.get(id);
                    if (!group?.parent) continue;
                    originalParents.set(group, group.parent);
                    pivot.add(group);
                }
            }
        }
        if (turn) pivot.quaternion.setFromAxisAngle(axes[turn.axis], turn.radians);
        for (const id of dirty) {
            const piece = pieces.get(id);
            const group = model.groups.get(id);
            if (!piece || !group) continue;
            setPose(piece, group, frame);
        }
        if (!snapshot) {
            root.updateWorldMatrix(true, true);
            inverse.copy(presentation.matrixWorld).invert();
            if (model.interactionBounds) bounds.copy(model.interactionBounds);
            else
                for (const item of model.pickables) {
                    const mesh = item as Mesh;
                    if (!mesh.geometry) continue;
                    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
                    if (!mesh.geometry.boundingBox) continue;
                    bounds.union(
                        mesh.geometry.boundingBox
                            .clone()
                            .applyMatrix4(new Matrix4().multiplyMatrices(inverse, item.matrixWorld)),
                    );
                }
        }
        snapshot = next;
        const cubeEffects = frame.appearance?.cube;
        if (hadCubeEffects || cubeEffects?.length) {
            presentation.position.set(0, 0, 0);
            presentation.quaternion.identity();
            presentation.scale.setScalar(1);
            if (cubeEffects?.length)
                applyEffects(cubeEffects, presentation.position, presentation.quaternion, presentation.scale);
            hadCubeEffects = Boolean(cubeEffects?.length);
        }
        materials.reset();
        materials.apply(model, frame.appearance);
        if (model.update) {
            model.root.updateWorldMatrix(true, true);
            inverse.copy(model.root.matrixWorld).invert();
            model.update({
                snapshot: next,
                frame,
                pieceSpacing,
                compute,
                contacts: frame.contacts ?? [],
                getPieceMatrix(id, target) {
                    const piece = model?.groups.get(id);
                    if (!piece) return false;
                    target.multiplyMatrices(inverse, piece.matrixWorld);
                    return true;
                },
            });
        }
    }

    function drawEffects(camera: Camera) {
        if (mounted?.active) {
            root.updateWorldMatrix(true, true);
            mounted.draw(camera);
        }
    }
    return {
        drawEffects,
        async create(context: RendererContext) {
            const { model: definition } = context;
            if (definition && definition.format !== 'three' && definition.format !== 'mesh')
                throw new Error(`Unsupported Three.js model format: ${definition.format}`);
            const { skin, geometry, dimensions, pieceSpacing: spacing = defaultPieceSpacing, signal } = context;
            pieceSpacing = spacing;
            setPose = createGroupPose(spacing, applyEffects);
            const input: ModelContext = {
                wireframe: context.wireframeColor !== undefined,
                skin,
                geometry,
                dimensions,
                pieceSpacing,
                signal,
                features: compute ? ['compute'] : [],
            };
            const builder =
                definition?.format === 'three'
                    ? ((await definition.prepare(input)) as ModelBuilder<ThreeCubeModel>)
                    : await defaultModel.prepare(input, { model: definition });
            let wireframe: Awaited<ReturnType<typeof createWireframe>>;
            try {
                wireframe = await createWireframe(context.wireframeColor, Boolean(compute));
                signal.throwIfAborted();
                mounted = await mountThreeEffects(context, compute);
            } catch (error) {
                try {
                    wireframe?.dispose();
                } finally {
                    builder.dispose();
                }
                throw error;
            }
            const materials = createMaterialEffects();
            return {
                view: new ThreeCubeView(
                    {
                        presentation,
                        bounds,
                        get snapshot() {
                            return snapshot;
                        },
                        get model() {
                            return model;
                        },
                    },
                    pieceSpacing,
                    root,
                    drawEffects,
                    canvas,
                    camera,
                ),
                get continuous() {
                    return model?.continuous;
                },
                render(next: CubeSnapshot, frame: RenderFrame) {
                    render(next, frame, builder, materials, wireframe);
                },
                dispose() {
                    clearPivot();
                    presentation.removeFromParent();
                    presentation.clear();
                    presentation.position.set(0, 0, 0);
                    presentation.quaternion.identity();
                    presentation.scale.setScalar(1);
                    const errors: unknown[] = [];
                    for (const dispose of [
                        () => mounted?.dispose(),
                        materials.dispose,
                        () => wireframe?.dispose(),
                        () => builder.dispose(),
                    ]) {
                        try {
                            dispose();
                        } catch (error) {
                            errors.push(error);
                        }
                    }
                    mounted = undefined;
                    model = undefined;
                    snapshot = undefined;
                    wasResetting = false;
                    hadCubeEffects = false;
                    previousEffects.clear();
                    bounds.makeEmpty();
                    if (errors.length) throw new AggregateError(errors, 'Failed to dispose Three.js cube');
                },
            };
        },
    };
}
