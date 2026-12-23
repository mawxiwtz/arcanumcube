import { Matrix3, Matrix4, Vector3 } from 'three';
import type { Box3, Camera, Intersection, Object3D, Raycaster } from 'three';
import { getFaceNormal, type Color, type CubeSnapshot, type Face, type Vector } from '@arcanumcube/core';
import type { CubeView } from './plugin.js';
import type { ThreeCubeModel } from './three-model.js';

export type { CubeView };

export interface CubeHit {
    readonly pieceId: number;
    readonly face: Face;
    readonly color?: Color;
    readonly position: Vector;
    readonly distance: number;
    /** World-space point, followed by cube-space and piece-space coordinates. */
    readonly point: Vector3;
    readonly localPoint: Vector3;
    readonly piecePoint: Vector3;
    /** Logical face normal in cube space and in the piece's rest coordinates. */
    readonly normal: Vector3;
    readonly pieceNormal: Vector3;
    /** Absent when the ray went through a gap between pieces. */
    readonly intersection?: Intersection;
}

declare module './plugin.js' {
    interface CubeView {
        readonly camera?: Camera;
        pick(raycaster: Raycaster): CubeHit | undefined;
        getBounds(target: Box3): Box3;
        getWorldMatrix(target: Matrix4): Matrix4;
        /** Copy the piece-to-cube transform including an in-progress turn. */
        getPieceMatrix(pieceId: number, target: Matrix4): boolean;
    }
}

function visible(object: Object3D) {
    for (let node: Object3D | null = object; node; node = node.parent) {
        if (!node.visible) return false;
    }
    return true;
}

interface ViewSource {
    readonly model?: ThreeCubeModel;
    readonly snapshot?: CubeSnapshot;
    readonly presentation: Object3D;
    readonly bounds: Box3;
}

export class ThreeCubeView implements CubeView {
    constructor(
        private readonly source: ViewSource,
        readonly pieceSpacing: number,
        readonly canvas?: HTMLCanvasElement,
        readonly camera?: Camera,
    ) {}

    get model() {
        return this.source.model;
    }

    getBounds(target: Box3) {
        return target.copy(this.source.bounds);
    }

    getWorldMatrix(target: Matrix4) {
        const { presentation } = this.source;
        presentation.updateWorldMatrix(true, false);
        return target.copy(presentation.matrixWorld);
    }

    getPieceMatrix(pieceId: number, target: Matrix4) {
        const piece = this.model?.groups.get(pieceId);
        if (!piece) return false;
        piece.updateWorldMatrix(true, false);
        target.copy(this.source.presentation.matrixWorld).invert().multiply(piece.matrixWorld);
        return true;
    }

    pick(raycaster: Raycaster): CubeHit | undefined {
        const { presentation, snapshot, bounds, model } = this.source;
        if (!snapshot || !model || !visible(presentation)) return;
        presentation.updateWorldMatrix(true, true);
        const inverse = new Matrix4().copy(presentation.matrixWorld).invert();
        const intersection = raycaster
            .intersectObjects([...model.pickables], false)
            .find(({ object }) => visible(object) && model.getHit(object));
        const hit = intersection && model.getHit(intersection.object);
        const localPoint = intersection
            ? intersection.point.clone().applyMatrix4(inverse)
            : raycaster.ray.clone().applyMatrix4(inverse).intersectBox(bounds, new Vector3());
        if (!localPoint) return;
        const point = localPoint.clone().applyMatrix4(presentation.matrixWorld);
        const distance = point.distanceTo(raycaster.ray.origin);
        if (distance < raycaster.near || distance > raycaster.far) return;
        const piece = snapshot.pieces.find((p) =>
            hit
                ? p.id === hit.pieceId
                : p.position.every(
                      (v, i) =>
                          v === Math.max(-1, Math.min(1, Math.round(localPoint.getComponent(i) / this.pieceSpacing))),
                  ),
        );
        if (!piece?.stickers.length) return;
        const group = model.groups.get(piece.id);
        if (!group || !visible(group)) return;
        // Body hits use the closest logical face. Gap hits use the nearest bounding plane.
        const meshNormal = intersection?.face?.normal
            .clone()
            .applyNormalMatrix(new Matrix3().getNormalMatrix(inverse.multiply(intersection.object.matrixWorld)));
        const score = (face: Face) => {
            const normal = new Vector3(...getFaceNormal(face));
            if (meshNormal) return normal.dot(meshNormal);
            const axis = normal.toArray().findIndex((v) => v !== 0);
            const limit = normal.getComponent(axis) > 0 ? bounds.max : bounds.min;
            return -Math.abs(localPoint.getComponent(axis) - limit.getComponent(axis));
        };
        const { face } =
            piece.stickers.find((s) => s.color === hit?.color) ??
            piece.stickers.reduce((a, b) => (score(b.face) > score(a.face) ? b : a));
        const normal = new Vector3(...getFaceNormal(face));
        const toPiece = new Matrix4().copy(group.matrixWorld).invert().multiply(presentation.matrixWorld);
        return {
            pieceId: piece.id,
            position: [...piece.position],
            color: hit?.color,
            face,
            distance,
            point,
            localPoint,
            piecePoint: localPoint.clone().applyMatrix4(toPiece),
            normal,
            pieceNormal: normal.clone().transformDirection(toPiece),
            intersection,
        };
    }
}
