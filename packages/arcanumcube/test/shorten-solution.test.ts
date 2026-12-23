import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ArcanumCubeCore, TWISTS, invertTwist } from '@arcanumcube/core';
import type { Twist } from '@arcanumcube/core';
import { shortenSolution } from '../src/index.js';

const rotationGenerators: readonly Twist[][] = [
    ['R', "M'", "L'"],
    ['U', "E'", "D'"],
    ['F', 'S', "B'"],
];

function pose(cube: ArcanumCubeCore) {
    return JSON.stringify(cube.snapshot().pieces.map(({ position, orientation }) => [position, orientation]));
}

function rotations() {
    const solved = new ArcanumCubeCore();
    const visited = new Map<string, Twist[]>([[pose(solved), []]]);
    for (const prefix of visited.values()) {
        for (const generator of rotationGenerators) {
            const cube = solved.clone();
            const path = [...prefix, ...generator];
            cube.twist(path);
            const key = pose(cube);
            if (!visited.has(key)) visited.set(key, path);
        }
    }
    assert.equal(visited.size, 24);
    return [...visited.values()];
}

const orientations = rotations();
const assertEquivalent = (initial: ArcanumCubeCore, before: readonly Twist[], after: readonly Twist[]) => {
    const original = initial.clone();
    original.twist(before);
    const shortened = initial.clone();
    shortened.twist(after);
    const expected = pose(shortened);
    assert.ok(
        orientations.some((rotation) => {
            const rotated = original.clone();
            rotated.twist(rotation);
            return pose(rotated) === expected;
        }),
        `${before.join(' ')} → ${after.join(' ')}`,
    );
};

const cases: [Twist[], Twist[]][] = [
    [[], []],
    [['M'], ['M']],
    [['L', 'M', "L'"], ['M']],
    [['R2', 'R2'], []],
    [['U', 'U', 'U'], ["U'"]],
    [['B2', "B'"], ['B']],
    [["B'", 'B2'], ['B']],
    [['B2', 'B'], ["B'"]],
    [['E2', "E'"], ['E']],
    [['S2', 'S2'], []],
    [["M'", 'R'], ['L']],
    [['R', "M'"], ['L']],
    [['U', "E'"], ['D']],
    [
        ['R', "M'", 'U'],
        ['L', 'F'],
    ],
    [
        ['F', 'R', "M'", "L'", 'U'],
        ['F', 'F'],
    ],
    [['R', 'U', "U'", "R'"], []],
    [['R', 'U', 'B2', 'B2', "U'", "R'"], []],
    [
        ['U', 'D', 'U', "D'"],
        ['U', 'U'],
    ],
    [['D', 'U', "D'", 'U2'], ["U'"]],
    [['R', 'L', "R'"], ['L']],
    [['R', 'M', "M'", "R'"], []],
    [['U2'], ['U', 'U']],
];

for (const [before, expected] of cases) {
    test(`shortens ${before.join(' ') || '∅'} to ${expected.join(' ') || '∅'}`, () => {
        const input = Object.freeze([...before]);
        const after = shortenSolution(input);
        assert.deepEqual(after, expected);
        assert.deepEqual(input, before);
        assert.notEqual(after, input);
        assertEquivalent(new ArcanumCubeCore(), input, after);
    });
}

test('supports half-turn notation for all outer and middle layers', () => {
    for (const move of TWISTS.filter((move) => move.endsWith('2'))) {
        const quarter = move[0] as Twist;
        const inverse = invertTwist(quarter);
        assert.deepEqual(shortenSolution([quarter, quarter], { doubleTwist: true }), [move]);
        assert.deepEqual(shortenSolution([inverse, inverse], { doubleTwist: true }), [move]);
        assert.deepEqual(shortenSolution([move, move], { doubleTwist: true }), []);
        assert.deepEqual(shortenSolution([move, inverse], { doubleTwist: true }), [quarter]);
    }
    assert.deepEqual(shortenSolution(['F', 'R', "M'", "L'", 'U'], { doubleTwist: true }), ['F2']);
});

test('removes whole-cube rotations, also from the middle of a longer sequence', () => {
    for (const rotation of orientations) {
        assert.deepEqual(shortenSolution(rotation), []);
        for (const move of ['U', "M'", 'E2', 'S'] as const) {
            const before = ['B', ...rotation, move] as Twist[];
            for (const doubleTwist of [false, true]) {
                const after = shortenSolution(before, { doubleTwist });
                assert.ok(after.length <= (move.endsWith('2') && !doubleTwist ? 3 : 2));
                assertEquivalent(new ArcanumCubeCore(), before, after);
            }
        }
    }
});

test('the example with M instead of M prime preserves its different effect', () => {
    const before: Twist[] = ['F', 'R', 'M', "L'", 'U'];
    const after = shortenSolution(before);
    assert.notDeepEqual(after, ['F', 'F']);
    assertEquivalent(new ArcanumCubeCore(), before, after);
});

test('preserves oriented pieces on scrambled boards and reaches a fixed point', () => {
    let seed = 73;
    const random = (count: number): Twist[] =>
        Array.from({ length: count }, () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return TWISTS[seed % TWISTS.length];
        });
    for (let trial = 0; trial < 100; trial++) {
        const cube = new ArcanumCubeCore({ oriented: true });
        cube.twist(random(14));
        const before = random(trial % 3 === 0 ? 65 : trial % 29);
        const quarterCount = before.reduce((count, move) => count + (move.endsWith('2') ? 2 : 1), 0);
        for (const doubleTwist of [false, true]) {
            const after = shortenSolution(before, { doubleTwist });
            assertEquivalent(cube, before, after);
            assert.ok(after.length <= (doubleTwist ? before.length : quarterCount));
            if (!doubleTwist) assert.ok(after.every((move) => !move.endsWith('2')));
            assert.deepEqual(shortenSolution(after, { doubleTwist }), after);
        }
    }
});

test('rejects invalid input before normalizing half turns', () => {
    assert.throws(() => shortenSolution(['X2' as Twist]), RangeError);
    assert.throws(() => shortenSolution(['U', 'M3' as Twist]), RangeError);
});
