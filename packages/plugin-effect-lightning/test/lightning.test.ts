import { deepEqual, equal, ok, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { ArcanumCubeCore } from '@arcanumcube/core';
import { createLightningAnimation } from '../src/animation.js';
import { lightningEffect } from '../src/index.js';

test('lightning reacts to committed turns, completion and reset, using the configured timing', () => {
    const core = new ArcanumCubeCore();
    const hook = createLightningAnimation({
        ambient: { intensity: 0 },
        palette: { coreColor: 0xabcdef },
        twist: { count: [2, 2], durationMs: 80, peakMs: 10 },
        solved: { count: 1, durationMs: 160, flashMs: 20, decayStartMs: 60, flashIntensity: 0 },
    })();
    const sample = (timeMs: number, change?: Parameters<typeof hook.sample>[0]['change']) =>
        hook.sample({ snapshot: core.snapshot(), timeMs, change }) ?? [];
    equal(sample(0).length, 0);
    core.twist('R');
    const change = { kind: 'turn', id: 1, move: 'R', axis: 0, layer: 1 } as const;
    const first = sample(10, change);
    equal(first.length, 2);
    equal(first[0].profile.coreColor, 0xabcdef);
    ok(first.every(({ route }) => route.origin.pieceId >= 0));
    deepEqual(sample(10, change), first);
    equal(sample(90).length, 0);

    core.undo();
    const done = sample(100, { ...change, id: 2, move: "R'" });
    equal(done.length, 1);
    equal(done[0].route.center, true);
    equal(sample(200)[0].route.center, false);
    equal(sample(260).length, 0);
    core.twist('R');
    equal(sample(270, { ...change, id: 3 }).length, 2);
    core.reset();
    equal(sample(275, { kind: 'reset', id: 4 }).length, 0);
});

test('lightning validates option ranges and emits a deterministic configurable ambient arc', async () => {
    throws(() => lightningEffect({ ambient: { count: [4, 1] } }), RangeError);
    throws(() => lightningEffect({ solved: { flashMs: 150, decayStartMs: 100 } }), RangeError);
    throws(() => lightningEffect({ palette: { coreColor: 0x1000000 } }), RangeError);
    const prepare = createLightningAnimation({
        ambient: { count: [1, 1], gapMs: [0, 0], lifetimeMs: [80, 80], palette: { coreColor: 0x123456 } },
        seed: 42,
    });
    const snapshot = new ArcanumCubeCore().snapshot();
    const a = prepare().sample({ snapshot, timeMs: 0 });
    const b = prepare().sample({ snapshot, timeMs: 1000 });
    deepEqual(a, b);
    equal(a?.[0].profile.coreColor, 0x123456);
});

test('ambient lightning varies the gap between consecutive arcs in one slot', async () => {
    const prepare = createLightningAnimation({
        ambient: { count: [1, 1], lifetimeMs: [10, 10], gapMs: [25, 75] },
        seed: 42,
    });
    const hook = prepare();
    const snapshot = new ArcanumCubeCore().snapshot();
    const starts: number[] = [];
    let active = false;
    for (let timeMs = 0; timeMs < 700; timeMs++) {
        const next = Boolean(hook.sample({ snapshot, timeMs })?.length);
        if (timeMs > 0 && next && !active) starts.push(timeMs);
        active = next;
    }
    const gaps = starts.slice(1).map((start, index) => start - starts[index] - 10);
    ok(gaps.length > 4);
    ok(gaps.every((gap) => gap >= 25 && gap <= 75));
    ok(new Set(gaps).size > 1);
});
