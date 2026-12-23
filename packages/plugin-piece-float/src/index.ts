import type { PieceAnimationPlugin } from '@arcanumcube/arcanumcube/plugin';

export interface FloatPiecesOptions {
    readonly amplitude?: number;
    readonly periodMs?: number;
    readonly phaseOffset?: number;
}

export function floatPieces({
    amplitude = 0.032,
    periodMs = 640 * Math.PI,
    phaseOffset = 0.4,
}: FloatPiecesOptions = {}): PieceAnimationPlugin & { readonly id: 'float' } {
    if (!Number.isFinite(amplitude) || amplitude < 0) throw new RangeError('amplitude must be finite and non-negative');
    if (!Number.isFinite(periodMs) || periodMs <= 0) throw new RangeError('periodMs must be finite and positive');
    if (!Number.isFinite(phaseOffset)) throw new RangeError('phaseOffset must be finite');

    return {
        kind: 'animation',
        target: 'piece',
        id: 'float',
        apiVersion: 1,
        sample: (piece, timeMs) => ({
            position: [
                0,
                Math.sin(((timeMs % periodMs) / periodMs) * 2 * Math.PI + piece.id * phaseOffset) * amplitude,
                0,
            ],
        }),
    };
}
