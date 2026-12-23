import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ArcanumCubeCore, TWISTS } from '@arcanumcube/core';
import type { Twist } from '@arcanumcube/core';
import { createCpuPredictor } from '../src/cpu.js';
import { decodeWeights } from '../src/model.js';
import { solve } from '../src/runtime.js';
import { nextState, search } from '../src/search.js';
import reference from './reference.json';

const weights = await readFile('packages/plugin-solver-twistcost/assets/weights.bin');
const input = (colors: string) => Uint8Array.from(colors, Number);
const model = decodeWeights(weights);

test('fixed weight layout decodes the original quantized asset', () => {
    assert.equal(
        createHash('sha256').update(weights).digest('hex'),
        '56e271aa0afb02db66de58c9299d247c47044d1393d5e5c097c92251d8fa38e6',
    );
    assert.equal(model.kernels.length, 9);
    assert.equal(model.normalizations.length, 12);
    assert.throws(() => decodeWeights(weights.subarray(1)), /length/);
});

test('all reference positions and single turns use the same face, row, and move order as the legacy core', () => {
    for (const { moves, colors } of reference.fixtures) {
        const cube = new ArcanumCubeCore();
        cube.twist(moves as Twist[]);
        assert.equal(cube.getStickerColors().join(''), colors, moves.join(' '));
    }
    const colors = reference.fixtures.at(-1)!.colors;
    for (const move of TWISTS.filter((move) => !move.endsWith('2'))) {
        const cube = ArcanumCubeCore.fromStickerColors(input(colors));
        cube.twist(move);
        assert.deepEqual([...nextState(input(colors), move)], cube.getStickerColors(), move);
    }
});

test('CPU scores match TensorFlow.js 4.22.0 on all 62 reference positions', () => {
    const predict = createCpuPredictor(model);
    const states = input(reference.fixtures.map(({ colors }) => colors).join(''));
    const scores = predict(states) as Float32Array;
    assert.equal(scores.length, reference.fixtures.length);
    assert.deepEqual(scores, createCpuPredictor(model, false)(states));
    let worst = 0;
    for (const [{ moves, score }, actual] of reference.fixtures.map((fixture, i) => [fixture, scores[i]] as const)) {
        const error = Math.abs(actual - score);
        worst = Math.max(worst, error);
        assert.ok(error <= 0.00002, `${moves.join(' ')}: expected ${score}, got ${actual} (error ${error})`);
    }
    assert.deepEqual(predict(states.subarray(54 * 29, 54 * 30)), scores.slice(29, 30));
    assert.deepEqual(predict(new Uint8Array()), new Float32Array());
    assert.throws(() => predict(new Uint8Array(53)), /batch/);
    assert.ok(scores.some((value) => value > 1));
    console.log('TwistCost CPU max absolute reference error:', worst);
});

test('search accepts all 24 completed orientations without inference', async () => {
    for (const fixture of reference.fixtures.slice(0, 24)) {
        const answer = await search(
            input(fixture.colors),
            () => assert.fail('unexpected inference'),
            () => {},
        );
        assert.deepEqual(answer, []);
    }
});

test('search short-circuits before inference for a cube one move from completion', async () => {
    const cube = new ArcanumCubeCore();
    cube.twist("M'");
    const answer = await search(
        Uint8Array.from(cube.getStickerColors()),
        () => assert.fail('unexpected inference'),
        () => {},
    );
    assert.deepEqual(answer, ['M']);
});

test('twistcost runtime falls back to CPU without WebGPU and solves a nontrivial cube', async () => {
    const cube = new ArcanumCubeCore();
    cube.twist(['M', 'U', 'R']);
    const url = 'data:application/octet-stream;base64,' + weights.toString('base64');
    const reports: { estimate?: number; expanded?: number; backend?: string }[] = [];
    const answer = await solve(cube.snapshot(), { weightsUrl: url }, (progress) => reports.push(progress), 'auto');
    assert.deepEqual(answer, ["R'", "U'", "M'"]);
    assert.equal(reports.at(-1)?.expanded, 20);
    cube.twist(answer);
    assert.ok(cube.isSolved());
    assert.ok(reports.some(({ estimate, backend }) => estimate !== undefined && backend === 'cpu'));
    const estimates = reports.flatMap(({ estimate }) => (estimate === undefined ? [] : [estimate]));
    assert.ok(estimates.every((estimate, i) => estimate >= (estimates[i - 1] ?? 0) && estimate < 1));
});

test('every pair of quarter turns solves before loading weights', async () => {
    const moves = TWISTS.filter((move) => !move.endsWith('2'));
    for (const first of moves)
        for (const second of moves) {
            const cube = new ArcanumCubeCore();
            cube.twist([first, second]);
            const answer = await solve(
                cube.snapshot(),
                undefined,
                () => assert.fail('unexpected model preparation'),
                'auto',
            );
            assert.ok(answer.length <= 2);
            cube.twist(answer);
            assert.ok(cube.isSolved());
        }
});

test('search enforces the optional expansion budget and validates predictor output', async () => {
    const cube = new ArcanumCubeCore();
    cube.twist(['M', 'U', 'R']);
    const state = Uint8Array.from(cube.getStickerColors());
    await assert.rejects(
        search(
            state,
            (x) => new Float32Array(x.length / 54),
            () => {},
            100,
            1,
        ),
        /limit reached/,
    );
    await assert.rejects(
        search(
            state,
            () => new Float32Array(),
            () => {},
        ),
        /prediction count/,
    );
    await assert.rejects(
        search(
            state,
            () => new Float32Array(),
            () => {},
            0,
        ),
        /batch size/,
    );
});

test('CPU can abort between chunks and reuse the loaded model', async () => {
    const cube = new ArcanumCubeCore();
    cube.twist(['M', 'U', 'R']);
    const controller = new AbortController();
    const weightsUrl = 'data:application/octet-stream;base64,' + weights.toString('base64');
    const pending = solve(
        cube.snapshot(),
        { weightsUrl },
        () => setTimeout(() => controller.abort(), 0),
        'cpu',
        controller.signal,
    );
    await assert.rejects(Promise.resolve(pending), { name: 'AbortError' });
    await assert.rejects(
        Promise.resolve(solve(cube.snapshot(), { weightsUrl, maxExpanded: 1 }, () => {}, 'cpu')),
        /limit reached/,
    );
});
