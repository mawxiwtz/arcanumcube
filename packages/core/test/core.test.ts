import { deepStrictEqual, equal, throws } from 'node:assert/strict';
import { test } from 'node:test';
import {
    ArcanumCubeCore,
    createScramble,
    FACES,
    getFaceNormal,
    getStickerIndex,
    getStickerLocation,
    invertTwist,
    TWISTS,
} from '../src/index.js';
import { expectedMoves } from './moves.js';

const solved = new ArcanumCubeCore().getStickerColors();

for (const move of TWISTS) {
    test(`${move} matches fixture, round-trips through colors, and has an inverse`, () => {
        const cube = new ArcanumCubeCore();
        cube.twist(move);
        equal(cube.getStickerColors().join(''), expectedMoves[move]);
        const decoded = ArcanumCubeCore.fromStickerColors(cube.getStickerColors());
        deepStrictEqual(decoded.getHistory(), []);
        decoded.twist(invertTwist(move));
        deepStrictEqual(decoded.getStickerColors(), solved);
        cube.undo(0);
        deepStrictEqual(cube.getHistory(), [move]);
        cube.undo();
        deepStrictEqual(cube.getStickerColors(), solved);
    });
}

test('54 positions lie on their matching face and round-trip', () => {
    for (let index = 0; index < 54; index++) {
        const { face, position } = getStickerLocation(index);
        equal(face, FACES[Math.floor(index / 9)]);
        const normal = getFaceNormal(face);
        equal(
            position.reduce((sum, value, axis) => sum + value * normal[axis], 0),
            1,
        );
        equal(getStickerIndex(position, face), index);
    }
});

test('scrambles use quarter-turns by default and can opt into half-turns', () => {
    const random = () => 0.999;
    const quarter = createScramble(2, { random });
    const mixed = createScramble(2, { random, doubleTwist: true });
    equal(quarter.length, 2);
    equal(mixed.length, 2);
    equal(
        quarter.every((move) => move.endsWith("'")),
        true,
    );
    equal(
        mixed.every((move) => move.endsWith('2')),
        true,
    );
    equal(quarter[0][0] === quarter[1][0], false);
    equal(mixed[0][0] === mixed[1][0], false);
});

test('seeded scrambles round-trip, including mixed outer and middle turns', () => {
    let seed = 4029;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const cube = new ArcanumCubeCore();
    for (let i = 0; i < 100; i++) {
        const moves = createScramble(30, { random, doubleTwist: true });
        cube.twist(moves);
        const loaded = ArcanumCubeCore.fromStickerColors(Uint8Array.from(cube.getStickerColors()));
        deepStrictEqual(loaded.getStickerColors(), cube.getStickerColors());
        const next = TWISTS[i % TWISTS.length];
        loaded.twist(next);
        cube.twist(next);
        deepStrictEqual(loaded.getStickerColors(), cube.getStickerColors());
        equal(
            loaded.snapshot().pieces.filter(({ kind, orientation }) => kind === 'center' && orientation === null)
                .length,
            6,
        );
        cube.undo();
    }
    cube.reset();
    deepStrictEqual(cube.getHistory(), []);
    equal(cube.isSolved(), true);
});

test('invalid input rejects impossible edge flips and validates a full sequence before applying it', () => {
    const colors = [...solved];
    [colors[7], colors[10]] = [colors[10], colors[7]];
    throws(() => ArcanumCubeCore.fromStickerColors(colors), /edge orientation/);
    throws(() => ArcanumCubeCore.fromStickerColors([]), /54/);
    const cube = new ArcanumCubeCore();
    throws(() => cube.twist(['U', 'unknown' as never]), /Invalid twist/);
    deepStrictEqual(cube.getStickerColors(), solved);
    deepStrictEqual(cube.getHistory(), []);
});

test('whole-cube orientations are solved by color', () => {
    const cube = new ArcanumCubeCore();
    cube.twist(['R', "M'", "L'"]);
    equal(cube.isSolved(), true);
    equal(ArcanumCubeCore.fromStickerColors(cube.getStickerColors()).isSolved(), true);
});

test('a swapped pair of edges fails parity and a twisted corner fails orientation', () => {
    const swapped = [...solved];
    [swapped[10], swapped[19]] = [swapped[19], swapped[10]];
    throws(() => ArcanumCubeCore.fromStickerColors(swapped), /permutation parity/);
    const twisted = [...solved];
    [twisted[8], twisted[11], twisted[18]] = [twisted[11], twisted[18], twisted[8]];
    throws(() => ArcanumCubeCore.fromStickerColors(twisted), /corner orientation/);
});

test('a snapshot cannot change subsequent state reads', () => {
    const cube = new ArcanumCubeCore();
    const snapshot = cube.snapshot();
    Reflect.set(snapshot.pieces[0].position, 0, 42);
    Reflect.set(snapshot.pieces[0].orientation![0], 0, 42);
    Reflect.set(snapshot.colors, 0, 42);
    deepStrictEqual(cube.snapshot(), new ArcanumCubeCore().snapshot());
});

test('orientation is optional and detects a center rotated in place', () => {
    const moves = Array.from({ length: 5 }, () => ['R', 'U', "R'", 'U'] as const).flat();
    const normal = new ArcanumCubeCore();
    const oriented = new ArcanumCubeCore({ oriented: true });
    equal(normal.oriented, false);
    equal(oriented.oriented, true);
    equal(oriented.isSolved(), true);
    normal.twist(moves);
    oriented.twist(moves);
    deepStrictEqual(oriented.getStickerColors(), solved);
    equal(normal.isSolved(), true);
    equal(oriented.isSolved(), false);
    oriented.undo(moves.length);
    equal(oriented.isSolved(), true);
});

test('orientation mode accepts a whole-cube rotation but requires known center orientations', () => {
    const oriented = new ArcanumCubeCore({ oriented: true });
    oriented.twist(['R', "M'", "L'"]);
    equal(oriented.isSolved(), true);
    oriented.twist('U');
    equal(oriented.isSolved(), false);
    oriented.undo();
    equal(oriented.isSolved(), true);

    const imported = ArcanumCubeCore.fromStickerColors(solved, { oriented: true });
    equal(imported.oriented, true);
    equal(imported.isSolved(), false);
    imported.reset();
    equal(imported.oriented, true);
    equal(imported.isSolved(), true);
});

test('the axis tracks middle-layer turns, undo, reset, and a fresh color import', () => {
    const cube = new ArcanumCubeCore();
    const axis = () => {
        const piece = cube.snapshot().pieces.find(({ kind }) => kind === 'axis')!;
        return { ...piece, orientation: piece.orientation?.map((basis) => basis.map((value) => value + 0)) };
    };
    const initial = axis();
    for (const move of ['U', 'F2', "L'"] as const) {
        cube.twist(move);
        deepStrictEqual(axis(), initial);
    }
    const middleTurns = [
        [
            'M',
            [
                [1, 0, 0],
                [0, 0, 1],
                [0, -1, 0],
            ],
        ],
        [
            'E',
            [
                [0, 0, -1],
                [0, 1, 0],
                [1, 0, 0],
            ],
        ],
        [
            'S',
            [
                [0, -1, 0],
                [1, 0, 0],
                [0, 0, 1],
            ],
        ],
    ] as const;
    for (const [move, orientation] of middleTurns) {
        cube.twist(move);
        deepStrictEqual(axis().orientation, orientation);
        deepStrictEqual(axis().position, [0, 0, 0]);
        deepStrictEqual(axis().stickers, []);
        equal(cube.getStickerColors().length, 54);
        const imported = ArcanumCubeCore.fromStickerColors(cube.getStickerColors());
        deepStrictEqual(
            imported.snapshot().pieces.find(({ kind }) => kind === 'axis'),
            initial,
        );
        cube.undo();
        deepStrictEqual(axis(), initial);
    }
    cube.twist(['M', 'S']);
    cube.reset();
    deepStrictEqual(axis(), initial);
});
