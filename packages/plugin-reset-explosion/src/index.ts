import * as THREE from 'three';
import type { Piece } from '@arcanumcube/core';
import type { ResetAnimationPlugin, ResetPiecePose } from '@arcanumcube/arcanumcube/plugin';

type Phase = 'explode' | 'rotate' | 'contract';
type Easing = (progress: number) => number;
interface ResetPieceTransition {
    from: Piece;
    to: Piece;
    distance: number;
}

export interface ResetExplosionOptions {
    readonly durationMs?: number;
    readonly distance?: readonly [min: number, max: number];
    readonly easing?: Easing | Readonly<Partial<Record<Phase, Easing>>>;
}

const defaultDistance = [4, 5] as const;
const phaseDurationRatio = [6, 9, 7] as const;
const [explodeWeight, rotateWeight, contractWeight] = phaseDurationRatio;
const totalWeight = explodeWeight + rotateWeight + contractWeight;
const explodeEnd = explodeWeight / totalWeight;
const rotateEnd = (explodeWeight + rotateWeight) / totalWeight;

const easeInOutExpo: Easing = (t) => {
    if (t === 0 || t === 1) return t;
    return t < 0.5 ? 2 ** (20 * t - 10) / 2 : 1 - 2 ** (10 - 20 * t) / 2;
};
const easeInOutQuart: Easing = (t) => (t < 0.5 ? 8 * t ** 4 : 1 - 8 * (1 - t) ** 4);
const defaultExplodeEasing = easeInOutExpo;
const defaultRotateEasing = easeInOutQuart;
const defaultContractEasing = easeInOutExpo;

import { createPiecePose } from '@arcanumcube/arcanumcube/three-pose';

function createResetPose(setPose: ReturnType<typeof createPiecePose>) {
    const resetAxes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    const axis = new THREE.Vector3();
    const qFrom = new THREE.Quaternion();
    const qTo = new THREE.Quaternion();
    const arc = new THREE.Quaternion();
    const partial = new THREE.Quaternion();
    const residual = new THREE.Quaternion();
    return (
        { from: source, to: target, distance }: ResetPieceTransition,
        phase: Phase,
        progress: number,
        position: THREE.Vector3,
        rotation: THREE.Quaternion,
    ) => {
        if (source.kind === 'axis') {
            setPose(source, position, rotation);
            if (phase !== 'explode') {
                setPose(target, to, qTo);
                rotation.slerp(qTo, phase === 'rotate' ? progress : 1);
            }
            return;
        }
        if (phase === 'explode') {
            setPose(source, position, rotation);
            position.addScaledVector(from.copy(position).normalize(), distance * progress);
            return;
        }
        if (phase === 'contract') {
            setPose(target, position, rotation);
            position.addScaledVector(to.copy(position).normalize(), distance * (1 - progress));
            return;
        }

        setPose(source, from, qFrom);
        setPose(target, to, qTo);
        const radius = from.length() + distance;
        from.normalize();
        to.normalize();
        const dot = from.dot(to);
        if (dot < -1 + 1e-8) {
            const first = source.id % 3;
            const basis = [resetAxes[first], resetAxes[(first + 1) % 3], resetAxes[(first + 2) % 3]].reduce(
                (best, next) => (Math.abs(from.dot(next)) < Math.abs(from.dot(best)) ? next : best),
            );
            axis.crossVectors(from, basis).normalize();
            arc.setFromAxisAngle(axis, Math.PI);
        } else {
            arc.setFromUnitVectors(from, to);
        }
        partial.identity().slerp(arc, progress);
        position.copy(from).applyQuaternion(partial).multiplyScalar(radius);
        residual.copy(arc).invert().multiply(qTo);
        rotation.copy(qFrom).slerp(residual, progress).premultiply(partial);
    };
}

export function resetExplosion({
    durationMs = 2000,
    distance = defaultDistance,
    easing = {},
}: ResetExplosionOptions = {}): ResetAnimationPlugin {
    const [min, max] = distance;
    if (distance.length !== 2 || !Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min) {
        throw new RangeError('Invalid Reset Explosion distance');
    }
    if (!Number.isFinite(durationMs) || durationMs < 0) {
        throw new RangeError('Invalid Reset Explosion durationMs');
    }
    const phases =
        typeof easing === 'function'
            ? { explode: easing, rotate: easing, contract: easing }
            : {
                  explode: easing.explode ?? defaultExplodeEasing,
                  rotate: easing.rotate ?? defaultRotateEasing,
                  contract: easing.contract ?? defaultContractEasing,
              };
    if (Object.values(phases).some((value) => typeof value !== 'function'))
        throw new TypeError('Invalid Reset Explosion easing');

    return {
        kind: 'animation',
        target: 'reset',
        id: 'reset-explosion',
        apiVersion: 1,
        durationMs,
        prepare({ from, to, pieceSpacing }) {
            const target = new Map(to.pieces.map((piece) => [piece.id, piece]));
            const transitions = from.pieces.map((piece) => ({
                from: piece,
                to: target.get(piece.id)!,
                distance: piece.kind === 'axis' ? 0 : min === max ? min : min + (max - min) * Math.random(),
            }));
            const sample = createResetPose(createPiecePose(pieceSpacing));
            const position = new THREE.Vector3();
            const rotation = new THREE.Quaternion();
            return ({ progress }) => {
                const phase = progress < explodeEnd ? 'explode' : progress < rotateEnd ? 'rotate' : 'contract';
                const fraction =
                    phase === 'explode'
                        ? progress / explodeEnd
                        : phase === 'rotate'
                          ? (progress - explodeEnd) / (rotateEnd - explodeEnd)
                          : (progress - rotateEnd) / (1 - rotateEnd);
                const eased = fraction <= 0 ? 0 : fraction >= 1 ? 1 : phases[phase](fraction);
                if (!Number.isFinite(eased)) throw new RangeError('Reset Explosion easing must return a finite number');
                const poses = new Map<number, ResetPiecePose>();
                for (const transition of transitions) {
                    sample(transition, phase, Math.min(1, Math.max(0, eased)), position, rotation);
                    poses.set(transition.from.id, { position: position.toArray(), quaternion: rotation.toArray() });
                }
                return poses;
            };
        },
    };
}
