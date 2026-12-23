export type Easing = (progress: number) => number;
export interface TwistOptions {
    readonly durationMs?: number;
    /** Threshold in radians. A turn commits strictly above this angle. */
    readonly commitAngle?: number;
    /** Duration of the animation from the drag position to its final pose. */
    readonly settleDurationMs?: number;
    readonly easing?: Easing;
}

export const defaultResetDurationMs = 1000;

export const smoothstep: Easing = (t) => t * t * (3 - 2 * t);

export function eased(progress: number, easing: Easing): number {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    const value = easing(progress);
    if (!Number.isFinite(value)) throw new RangeError('Easing must return a finite number');
    return Math.max(0, Math.min(1, value));
}

export function resolveTwistOptions(twist?: TwistOptions) {
    const twistDuration = twist?.durationMs ?? 0;
    if (!Number.isFinite(twistDuration) || twistDuration < 0) throw new RangeError('Invalid twist.durationMs');
    const twistEasing = twist?.easing ?? smoothstep;
    if (typeof twistEasing !== 'function') throw new TypeError('Invalid animation easing');
    const commitAngle = twist?.commitAngle ?? Math.PI / 12;
    const settleDurationMs = twist?.settleDurationMs ?? 140;
    if (!Number.isFinite(commitAngle) || commitAngle < 0 || commitAngle >= Math.PI / 2)
        throw new RangeError('Invalid twist.commitAngle');
    if (!Number.isFinite(settleDurationMs) || settleDurationMs < 0)
        throw new RangeError('Invalid twist.settleDurationMs');
    return { durationMs: twistDuration, easing: twistEasing, commitAngle, settleDurationMs };
}
