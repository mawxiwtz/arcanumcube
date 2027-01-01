import {
    piecePose,
    scale,
    dot,
    cross,
    axes,
    identity,
    between,
    axisAngle,
    product,
    unit,
    rotate,
    slerp,
} from '@arcanumcube/arcanumcube/pose';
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

function sample(
    { from, to, distance }: ResetPieceTransition,
    phase: Phase,
    t: number,
    spacing: number,
): ResetPiecePose {
    const a = piecePose(from, spacing),
        b = piecePose(to, spacing);
    if (from.kind === 'axis')
        return {
            position: a.position,
            quaternion: slerp(a.quaternion, b.quaternion, phase === 'explode' ? 0 : phase === 'rotate' ? t : 1),
        };
    if (phase !== 'rotate') {
        const pose = phase === 'explode' ? a : b;
        return {
            ...pose,
            position: scale(
                pose.position,
                1 + (distance * (phase === 'explode' ? t : 1 - t)) / Math.hypot(...pose.position),
            ),
        };
    }
    const u = unit(a.position),
        v = unit(b.position);
    const ordered = [0, 1, 2].map((i) => axes[(from.id + i) % 3]);
    const basis = ordered.reduce((x, y) => (Math.abs(dot(u, y)) < Math.abs(dot(u, x)) ? y : x));
    const arc = dot(u, v) < -1 + 1e-8 ? axisAngle(unit(cross(u, basis)), Math.PI) : between(u, v);
    const partial = slerp(identity, arc, t);
    const residual = product([-arc[0], -arc[1], -arc[2], arc[3]], b.quaternion);
    return {
        position: scale(rotate(partial, u), Math.hypot(...a.position) + distance),
        quaternion: product(partial, slerp(a.quaternion, residual, t)),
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
                    poses.set(
                        transition.from.id,
                        sample(transition, phase, Math.min(1, Math.max(0, eased)), pieceSpacing),
                    );
                }
                return poses;
            };
        },
    };
}
