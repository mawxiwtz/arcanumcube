import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { createDragTurn, isDragRelease } from '../src/drag-turn.js';

const origin = { x: 0, y: 0 };
const viewport = { width: 800, height: 600 };
const candidates = [
    { move: 'E' as const, direction: { x: 1, y: 0 } },
    { move: 'M' as const, direction: { x: 0, y: 1 } },
];

test('the same relative drag distance has the same angle in wide and tall canvases', () => {
    const wide = createDragTurn(origin, candidates, viewport);
    const tall = createDragTurn(origin, candidates, { width: 600, height: 800 });
    deepStrictEqual(wide({ x: 80, y: -45 }), tall({ x: 60, y: -60 }));
});

test('diagonal and axial drags of the same normalized length have the same angle', () => {
    const update = createDragTurn(origin, candidates, viewport);
    deepStrictEqual(update({ x: 100, y: 0 }), update({ x: 80, y: -45 }));
});

test('each displacement can select a different axis or reverse the turn', () => {
    const update = createDragTurn(origin, candidates, viewport);
    equal(update({ x: -60, y: 1 })?.move, "E'");
    equal(update({ x: 1, y: -120 })?.move, 'M');
    equal(update({ x: 1, y: 120 })?.move, "M'");
});

test('a drag tilted 20 degrees either way can commit the same turn around Z', () => {
    const update = createDragTurn(origin, [{ ...candidates[0], move: 'F' }, candidates[1]], viewport);
    for (const tilt of [-20, 0, 20]) {
        const heading = (tilt * Math.PI) / 180;
        for (const degrees of [14.9, 15.1]) {
            const distance = (degrees * Math.PI) / 540;
            const result = update({
                x: viewport.width * distance * Math.cos(heading),
                y: -viewport.height * distance * Math.sin(heading),
            });
            equal(result?.move, 'F');
            ok(Math.abs(result.fraction - degrees / 90) < 1e-8);
        }
    }
});

test('the legacy distance conversion includes angles beyond a quarter-turn', () => {
    const update = createDragTurn(origin, candidates, viewport);
    ok(update({ x: 500, y: 0 })!.fraction > 1);
});

test('mouse capture loss with the left button released is a release, while interruption still cancels', () => {
    equal(isDragRelease({ type: 'pointerup', pointerType: 'mouse', buttons: 0 }), true);
    equal(isDragRelease({ type: 'lostpointercapture', pointerType: 'mouse', buttons: 0 }), true);
    equal(isDragRelease({ type: 'lostpointercapture', pointerType: 'mouse', buttons: 1 }), false);
    equal(isDragRelease({ type: 'lostpointercapture', pointerType: 'touch', buttons: 0 }), false);
    equal(isDragRelease({ type: 'pointercancel', pointerType: 'mouse', buttons: 0 }), false);
});
