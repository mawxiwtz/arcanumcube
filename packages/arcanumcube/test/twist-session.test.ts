import { deepEqual, equal, ok, rejects, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { ArcanumCube, definePlugin, type RenderFrame, type TwistOptions } from '../src/index.js';

function createCube(twist: TwistOptions = {}) {
    const frames: RenderFrame[] = [];
    const renderer = definePlugin({
        kind: 'renderer',
        id: 'test',
        apiVersion: 1,
        supportsAnimation: true,
        create: () => ({
            render: (_, frame) => {
                frames.push(frame);
            },
            dispose() {},
        }),
    });
    const cube = new ArcanumCube({ renderer, twist, frameClock: 'external' });
    return { cube, frames, frame: () => frames.at(-1)! };
}

test('preview and theme use the same strict per-cube threshold for quarter and half turns', async (t) => {
    for (const degrees of [15, 30]) {
        const { cube, frame, frames } = createCube({ commitAngle: (degrees * Math.PI) / 180, settleDurationMs: 0 });
        t.after(() => cube.dispose());
        await cube.init();
        const session = cube.beginTwist()!;
        const boundary = session.preview("R'", degrees / 90);
        equal(boundary.pastCommitThreshold, false);
        equal(frames.length, 1);
        cube.update(1);
        equal(frame().turn?.pastCommitThreshold, false);
        equal(frame().turn?.phase, 'preview');
        await session.release();
        equal(cube.historyLength, 0);
        const next = cube.beginTwist()!;
        next.preview('U', 0.1);
        const result = next.preview('U2', 0.12);
        equal(result.pastCommitThreshold, degrees === 15);
        cube.update(2);
        equal(frame().turn?.pastCommitThreshold, result.pastCommitThreshold);
        equal(frame().turn?.radians, result.radians);
        await next.release();
        deepEqual(cube.getHistory(), degrees === 15 ? ['U2'] : []);
    }
});

test('a session owns the turn until release, cancellation, reset or disposal', async () => {
    const { cube, frame } = createCube({ settleDurationMs: 200 });
    equal(cube.beginTwist(), undefined);
    await cube.init();
    cube.update(0);
    const first = cube.beginTwist()!;
    equal(cube.beginTwist(), undefined);
    await rejects(cube.twist('R'), /already in progress/);
    first.preview('R', 1.2);
    first.clear();
    equal(first.active, true);
    await first.release();
    equal(cube.historyLength, 0);
    const second = cube.beginTwist()!;
    first.cancel();
    throws(() => first.preview('R', 1), /inactive/);
    throws(() => second.preview('U', NaN), RangeError);
    second.preview('F', 0.5);
    const done = second.release();
    equal(second.active, false);
    equal(cube.beginTwist(), undefined);
    cube.update(100);
    equal(frame().turn?.fraction, 0.75);
    equal(frame().turn?.phase, 'commit');
    equal(cube.historyLength, 0);
    cube.update(200);
    await done;
    await second.release();
    deepEqual(cube.getHistory(), ['F']);
    const cancelled = cube.beginTwist()!;
    cancelled.preview('L', 0.1);
    const returning = cancelled.release();
    cube.update(300);
    equal(frame().turn?.phase, 'cancel');
    cube.update(400);
    await returning;
    deepEqual(cube.getHistory(), ['F']);
    const stale = cube.beginTwist()!;
    stale.preview('R', 1);
    await cube.reset();
    equal(stale.active, false);
    const current = cube.beginTwist()!;
    await stale.release();
    ok(current.active);
    current.cancel();
    equal(cube.historyLength, 0);
    const last = cube.beginTwist()!;
    cube.dispose();
    equal(last.active, false);
    equal(cube.beginTwist(), undefined);
});

test('twist settings reject non-finite and out-of-range values', () => {
    for (const commitAngle of [NaN, -1, Math.PI / 2]) throws(() => createCube({ commitAngle }), RangeError);
    for (const settleDurationMs of [Infinity, -1]) throws(() => createCube({ settleDurationMs }), RangeError);
});
