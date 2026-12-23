import { deepStrictEqual, equal, ok, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { ArcanumCubeCore } from '@arcanumcube/core';
import { floatPieces } from '../src/index.js';

test('default Float matches the demo and uses a phase for each piece', () => {
    const cube = new ArcanumCubeCore();
    const pieces = cube.snapshot().pieces;
    for (const time of [0, 320, 2000, 6000]) {
        for (const piece of pieces) {
            const [x, y, z] = floatPieces().sample(piece, time)!.position!;
            deepStrictEqual([x, z], [0, 0]);
            ok(Math.abs(y - Math.sin(time / 320 + piece.id * 0.4) * 0.032) < 1e-12);
        }
    }
    equal(cube.isSolved(), true);
    deepStrictEqual(cube.getHistory(), []);
});

test('Float options define amplitude, period, and phase', () => {
    const [piece] = new ArcanumCubeCore().snapshot().pieces;
    const float = floatPieces({ amplitude: 0.2, periodMs: 400, phaseOffset: 0 });
    equal(float.sample(piece, 100)?.position?.[1], 0.2);
    equal(float.sample(piece, 500)?.position?.[1], 0.2);
    throws(() => floatPieces({ periodMs: 0 }), RangeError);
    throws(() => floatPieces({ amplitude: -1 }), RangeError);
    throws(() => floatPieces({ phaseOffset: Infinity }), RangeError);
});
