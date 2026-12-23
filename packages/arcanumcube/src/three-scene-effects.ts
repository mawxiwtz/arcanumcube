import { Box3, Group, Matrix4, Vector3 } from 'three';
import type { Camera, Mesh } from 'three';
import type { Color } from '@arcanumcube/core';
import type { MountedEffect, RendererContext } from './plugin.js';
import type { ThreeCompute } from './three-effect-context.js';
import type { ThreeCubeModel } from './three-model.js';

export async function mountThreeEffects({ sceneEffects, signal }: RendererContext, compute?: ThreeCompute) {
    const mounted: { root: Group; effect: MountedEffect }[] = [];
    let model: ThreeCubeModel | undefined;
    const cameraPosition = new Vector3();
    const modelInverse = new Matrix4();
    const stickerToPiece = new Matrix4();
    const stickerBounds = new Map<number, Map<Color, Box3>>();

    function dispose(): void {
        const errors: unknown[] = [];
        for (const { root, effect } of mounted.splice(0).reverse()) {
            try {
                effect.dispose();
            } catch (error) {
                errors.push(error);
            } finally {
                root.removeFromParent();
            }
        }
        stickerBounds.clear();
        if (errors.length) throw new AggregateError(errors, 'Failed to dispose scene effects');
    }

    function getStickerBounds(pieceId: number, color: Color, target: Box3): boolean {
        const group = model?.groups.get(pieceId);
        if (!model || !group) return false;
        let colors = stickerBounds.get(pieceId);
        const cached = colors?.get(color);
        if (cached) {
            target.copy(cached);
            return true;
        }
        const sticker = model.pickables.find((object) => {
            const hit = model?.getHit(object);
            return hit?.pieceId === pieceId && hit.color === color && (object as Mesh).isMesh;
        }) as Mesh | undefined;
        if (!sticker) return false;
        if (!sticker.geometry.boundingBox) sticker.geometry.computeBoundingBox();
        const bounds = sticker.geometry.boundingBox;
        if (!bounds || bounds.isEmpty()) return false;
        group.updateWorldMatrix(true, false);
        sticker.updateWorldMatrix(true, false);
        stickerToPiece.copy(group.matrixWorld).invert().multiply(sticker.matrixWorld);
        const box = bounds.clone().applyMatrix4(stickerToPiece);
        if (!colors) stickerBounds.set(pieceId, (colors = new Map()));
        colors.set(color, box);
        target.copy(box);
        return true;
    }

    try {
        for (const item of sceneEffects ?? []) {
            signal.throwIfAborted();
            const root = new Group();
            const effect = await item.mount('three', {
                root,
                signal,
                compute,
                getStickerBounds,
                getPieceMatrix(pieceId, target) {
                    const piece = model?.groups.get(pieceId);
                    if (!model || !piece) return false;
                    piece.updateWorldMatrix(true, false);
                    target.multiplyMatrices(modelInverse, piece.matrixWorld);
                    return true;
                },
                getCameraPosition(target) {
                    target.copy(cameraPosition);
                },
            });
            mounted.push({ root, effect });
            signal.throwIfAborted();
        }
    } catch (error) {
        try {
            dispose();
        } catch (cleanup) {
            throw new AggregateError([error, cleanup], 'Failed to mount and dispose scene effects');
        }
        throw error;
    }

    return {
        get active() {
            return mounted.length > 0;
        },
        attach(next: ThreeCubeModel) {
            model = next;
            for (const { root } of mounted) next.root.add(root);
        },
        draw(camera: Camera) {
            if (!model || !mounted.length) return;
            modelInverse.copy(model.root.matrixWorld).invert();
            camera.getWorldPosition(cameraPosition).applyMatrix4(modelInverse);
            for (const { effect } of mounted) effect.update();
        },
        dispose,
    };
}
