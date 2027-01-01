import { getFaceNormal } from '@arcanumcube/core';
import { Box3, Matrix4, Vector3 } from 'three';
import type { ThreeEffectContext } from '@arcanumcube/arcanumcube/three';
import { random } from './random.js';
import type { SurfaceDischarge, SurfaceSticker } from './lightning-types.js';

interface SurfacePoint {
    readonly sticker: SurfaceSticker;
    readonly u: number;
    readonly v: number;
}

interface RoutedDischarge {
    readonly from: SurfacePoint;
    readonly to: SurfacePoint;
    readonly wraps: boolean;
}

function samplePoint(sticker: SurfaceSticker, seed: number): SurfacePoint {
    return { sticker, u: (random(seed) - 0.5) * 0.78, v: (random(seed + 71) - 0.5) * 0.78 };
}

export function createSurfaceRouter(context: ThreeEffectContext) {
    const bounds = new Box3();
    const matrix = new Matrix4();
    const sample = new Vector3();
    const sampleNormal = new Vector3();
    const edge = new Vector3();
    const across = new Vector3();

    function resolve(point: SurfacePoint, offset: number, target: Vector3, normal: Vector3): boolean {
        const { pieceId, color } = point.sticker;
        if (!context.getPieceMatrix(pieceId, matrix)) return false;
        normal.set(...point.sticker.normal);
        const axis = point.sticker.normal.findIndex((component) => component !== 0);
        const uAxis = (axis + 1) % 3;
        const vAxis = (axis + 2) % 3;
        if (!context.getStickerBounds(pieceId, color, bounds)) {
            bounds.min.setScalar(-0.45);
            bounds.max.setScalar(0.45);
            bounds.min.setComponent(axis, -0.51);
            bounds.max.setComponent(axis, 0.51);
        }
        bounds.getCenter(target);
        target.setComponent(
            axis,
            normal.getComponent(axis) > 0 ? bounds.max.getComponent(axis) : bounds.min.getComponent(axis),
        );
        target.setComponent(
            uAxis,
            target.getComponent(uAxis) + point.u * (bounds.max.getComponent(uAxis) - bounds.min.getComponent(uAxis)),
        );
        target.setComponent(
            vAxis,
            target.getComponent(vAxis) + point.v * (bounds.max.getComponent(vAxis) - bounds.min.getComponent(vAxis)),
        );
        target.applyMatrix4(matrix);
        normal.transformDirection(matrix);
        target.addScaledVector(normal, offset);
        return true;
    }

    // Unfold the two face planes. A straight line on the unfolded surface
    // intersects their shared edge at the distance-weighted position below.
    function bend(from: Vector3, to: Vector3, first: Vector3, second: Vector3, target: Vector3): boolean {
        edge.crossVectors(first, second);
        const denominator = edge.lengthSq();
        if (denominator < 0.15 || from.dot(second) > to.dot(second) || to.dot(first) > from.dot(first)) return false;
        across.crossVectors(edge, first);
        target.copy(from).addScaledVector(across, (to.dot(second) - from.dot(second)) / denominator);
        edge.normalize();
        const firstDistance = from.distanceTo(target);
        const delta = across.subVectors(to, target);
        const along = delta.dot(edge);
        const secondDistance = delta.addScaledVector(edge, -along).length();
        const fraction = firstDistance / (firstDistance + secondDistance || 1);
        target.addScaledVector(edge, along * fraction);
        return true;
    }

    const candidateFrom = new Vector3();
    const candidateNormal = new Vector3();
    const candidateBend = new Vector3();

    function choose(route: SurfaceDischarge, seed: number): RoutedDischarge | undefined {
        const from = samplePoint(route.origin, seed + 17);
        if (!resolve(from, route.offset, candidateFrom, candidateNormal)) return;
        if (route.center) return { from, to: from, wraps: false };

        let best: RoutedDischarge | undefined;
        let score = -Infinity;
        const faceNormal = getFaceNormal(route.origin.face);
        for (const sticker of route.local ? [route.origin] : route.targets) {
            const targetFaceNormal = getFaceNormal(sticker.face);
            if (faceNormal.every((component, axis) => component === -targetFaceNormal[axis])) continue;
            const wraps = sticker.face !== route.origin.face;
            const sameSticker = sticker.pieceId === route.origin.pieceId && sticker.color === route.origin.color;
            const key = seed + sticker.pieceId * 977 + sticker.color * 199;
            for (let trial = 0; trial < 4; trial++) {
                const to = samplePoint(sticker, key + trial * 53);
                if (!resolve(to, route.offset, sample, sampleNormal)) continue;
                if (!wraps && candidateNormal.dot(sampleNormal) < 0.75) continue;
                if (wraps && !bend(candidateFrom, sample, candidateNormal, sampleNormal, candidateBend)) continue;
                const distance = wraps
                    ? candidateFrom.distanceTo(candidateBend) + candidateBend.distanceTo(sample)
                    : candidateFrom.distanceTo(sample);
                if (distance > route.length || distance < route.length * 0.25) continue;
                const priority = sameSticker ? 0 : 1;
                const rank = priority + (distance / route.length) * 0.45 + random(key + trial * 53 + 13) * 0.6;
                if (rank <= score) continue;
                best = { from, to, wraps };
                score = rank;
            }
        }
        if (best) return best;

        // Aim toward another point inside the same sticker, clipping to
        // the reach when a short arc has no suitable sampled destination.
        const target = samplePoint(route.origin, seed + 543);
        if (!resolve(target, route.offset, sample, sampleNormal)) return;
        const fraction = Math.min(1, route.length / candidateFrom.distanceTo(sample));
        const to = {
            ...target,
            u: from.u + (target.u - from.u) * fraction,
            v: from.v + (target.v - from.v) * fraction,
        };
        return { from, to, wraps: false };
    }

    return { resolve, choose, bend };
}
