import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ArcanumCubeCore, createScramble } from '@arcanumcube/core';
import { solve } from '../src/solver.js';
import type { Twist } from '@arcanumcube/core';

test('two-phase search solves reachable sticker states without a move history', async () => {
    let seed = 55;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 2 ** 32;
    const scrambles: Twist[][] = [
        ['M'],
        ["E'", 'S2', 'B', "F'", 'U2'],
        ...Array.from({ length: 12 }, () => createScramble(25, { random, doubleTwist: true })),
    ];
    for (const scramble of scrambles) {
        const original = new ArcanumCubeCore();
        original.twist(scramble);
        const colors = original.getStickerColors();
        const cube = ArcanumCubeCore.fromStickerColors(colors);
        const solution = await solve(colors);
        assert.deepEqual(cube.getHistory(), []);
        cube.twist(solution);
        assert.ok(cube.isSolved(), `${scramble.join(' ')} -> ${solution.join(' ')}`);
    }
});

test('returns an empty solution for a solved cube and rejects unreachable sticker states', async () => {
    const colors = new ArcanumCubeCore().getStickerColors();
    assert.deepEqual(await solve(colors), []);
    [colors[1], colors[10]] = [colors[10], colors[1]];
    await assert.rejects(solve(colors), RangeError);
});
