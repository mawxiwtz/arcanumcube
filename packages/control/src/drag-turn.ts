import { invertTwist } from '@arcanumcube/core';
import type { Twist } from '@arcanumcube/core';

export interface ScreenPoint {
    readonly x: number;
    readonly y: number;
}

export interface DragCandidate {
    readonly move: Twist;
    readonly direction: ScreenPoint;
}

export interface DragPreview {
    readonly move: Twist;
    readonly fraction: number;
}

const quarterTurn = Math.PI / 2;
export function isDragRelease(event: Pick<PointerEvent, 'type' | 'pointerType' | 'buttons'>): boolean {
    // A fast mouse release can lose capture before pointerup. Treating all capture
    // loss as cancellation drops valid turns, even after a full 90° drag.
    // Losing capture with the button held, touch interruptions and pointercancel still abort.
    return (
        event.type === 'pointerup' ||
        (event.type === 'lostpointercapture' && event.pointerType === 'mouse' && (event.buttons & 1) === 0)
    );
}

export function createDragTurn(
    origin: ScreenPoint,
    candidates: readonly DragCandidate[],
    viewport: { readonly width: number; readonly height: number },
    sensitivity = 1,
) {
    const directions = candidates.flatMap(({ move, direction }) => {
        const length = Math.hypot(direction.x, direction.y);
        if (!Number.isFinite(length) || length < 1e-8) return [];
        return [
            { move, x: direction.x / length, y: direction.y / length },
            { move: invertTwist(move), x: -direction.x / length, y: -direction.y / length },
        ];
    });
    const { width, height } = viewport;
    return (point: ScreenPoint): DragPreview | undefined => {
        const x = (point.x - origin.x) / width;
        const y = (origin.y - point.y) / height;
        const distance = Math.hypot(x, y);
        if (!Number.isFinite(distance) || distance === 0 || directions.length === 0) return undefined;
        const direction = directions.reduce((best, next) =>
            next.x * x + next.y * y > best.x * x + best.y * y ? next : best,
        );
        const radians = 3 * distance * sensitivity;
        return { move: direction.move, fraction: radians / quarterTurn };
    };
}
