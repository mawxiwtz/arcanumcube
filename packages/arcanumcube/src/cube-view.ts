import { Matrix3, Matrix4, Vector3, Raycaster } from 'three';
import type { Box3, Camera, Intersection, Object3D } from 'three';
import { getFaceNormal, type Color, type CubeSnapshot, type Face, type Vector } from '@arcanumcube/core';
import type { CubeView as BaseView, CubeBounds, Ray, CubeHit as Hit } from './view.js';
import type { ThreeCubeModel } from './three-model.js';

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

export interface CubeView extends BaseView {
    readonly object: import('three').Group;
    prepare(camera: Camera): void;
    readonly camera?: Camera;
    pick(ray: Ray): Hit | undefined;
    getBounds(): CubeBounds;
    getWorldMatrix(target: Float32Array): Float32Array;
    getPieceMatrix(id: number, target: Float32Array): boolean;
    pick(raycaster: Raycaster): CubeHit | undefined;
    getBounds(target: Box3): Box3;
    getWorldMatrix(target: Matrix4): Matrix4;
    /** Copy the piece-to-cube transform including an in-progress turn. */
    getPieceMatrix(pieceId: number, target: Matrix4): boolean;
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
        readonly object: import('three').Group,
        readonly prepare: (camera: Camera) => void,
        readonly canvas?: HTMLCanvasElement,
        readonly camera?: Camera,
    ) {}

    get model() {
        return this.source.model;
    }

    getBounds(): CubeBounds;
    getBounds(target: Box3): Box3;
    getBounds(target?: Box3): CubeBounds | Box3 {
        if (!target) return { min: this.source.bounds.min.toArray(), max: this.source.bounds.max.toArray() };
        return target.copy(this.source.bounds);
    }

    getWorldMatrix<T extends Float32Array | Matrix4>(target: T): T {
        const { presentation } = this.source;
        presentation.updateWorldMatrix(true, false);
        if (target instanceof Matrix4) target.copy(presentation.matrixWorld);
        else target.set(presentation.matrixWorld.elements);
        return target;
    }

    readonly #matrices = new Float32Array(27 * 16);
    get pieceMatrices() {
        for (let i = 0; i < 27; i++) this.getPieceMatrix(i, this.#matrices.subarray(i * 16, i * 16 + 16));
        return this.#matrices;
    }
    getPieceWorldMatrix(id: number, target: Float32Array) {
        const group = this.model?.groups.get(id);
        if (!group) return false;
        group.updateWorldMatrix(true, false);
        target.set(group.matrixWorld.elements);
        return true;
    }
    getPieceMatrix(pieceId: number, target: Matrix4 | Float32Array | number[]) {
        const piece = this.model?.groups.get(pieceId);
        if (!piece) return false;
        piece.updateWorldMatrix(true, false);
        const m = target instanceof Matrix4 ? target : new Matrix4();
        m.copy(this.source.presentation.matrixWorld).invert().multiply(piece.matrixWorld);
        if (!(target instanceof Matrix4)) m.toArray(target);
        return true;
    }

    pick(ray: Ray): Hit | undefined;
    pick(raycaster: Raycaster): CubeHit | undefined;
    pick(raycaster: Raycaster | Ray): CubeHit | Hit | undefined {
        if (!('ray' in raycaster)) {
            const hit = this.pick(
                new Raycaster(new Vector3(...raycaster.origin), new Vector3(...raycaster.direction).normalize()),
            );
            if (!hit) return;
            const {
                pieceId,
                face,
                color,
                position,
                distance,
                point,
                localPoint,
                piecePoint,
                normal,
                pieceNormal,
                intersection,
            } = hit;
            return {
                pieceId,
                face,
                color,
                position,
                distance,
                point: point.toArray(),
                localPoint: localPoint.toArray(),
                piecePoint: piecePoint.toArray(),
                normal: normal.toArray(),
                pieceNormal: pieceNormal.toArray(),
                intersection: intersection ? true : undefined,
            };
        }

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
