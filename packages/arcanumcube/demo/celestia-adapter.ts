import type { CubeControls } from '@arcanumcube/control/three';
import type { CelestiaInputHandler } from '@moonglow/celestia-controls/core';
import { InputResult } from '@moonglow/celestia-controls/core';

export function createCelestiaAdapter(
    controls: Pick<CubeControls, 'active' | 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel' | 'cancel'>,
): CelestiaInputHandler {
    return {
        onPointerDown(input) {
            if (input.action === 'roll' || input.pointerCount !== 1) return;
            if (controls.pointerDown(input.originalEvent)) return InputResult.Capture;
        },
        onPointerMove: ({ originalEvent }) => controls.pointerMove(originalEvent),
        onPointerRawUpdate: ({ originalEvent }) => controls.pointerMove(originalEvent),
        onPointerUp: ({ originalEvent }) => controls.pointerUp(originalEvent),
        onPointerCancel: ({ originalEvent }) => controls.pointerCancel(originalEvent),
        onGestureCancel: () => controls.cancel(),
        onWheel() {
            if (controls.active) return InputResult.Consume;
        },
    };
}
