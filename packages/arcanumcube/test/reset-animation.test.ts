import { inspectModel } from './inspect-model.js';
import { deepEqual, equal, ok, rejects, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { ArcanumCube, defaultTheme, definePlugin } from '../src/index.js';
import type { ArcanumCubeOptions, RenderFrame, ResetAnimationContext, ResetAnimationSample } from '../src/index.js';
import { ArcanumCube as SceneCube } from '../../arcanumcube/test/scene-cube.js';
import { resetExplosion } from '@arcanumcube/plugin-reset-explosion';
import { ArcanumCubeCore } from '@arcanumcube/core';
import { createPiecePose } from '../src/three-pose.js';

function inspect(options: Omit<ArcanumCubeOptions, 'renderer' | 'frameClock'> = {}) {
    const frames: RenderFrame[] = [];
    const renderer = definePlugin({
        kind: 'renderer',
        id: 'inspect',
        apiVersion: 1,
        supportsAnimation: true,
        create: () => ({
            render(_: unknown, frame: RenderFrame) {
                frames.push(frame);
            },
            dispose() {},
        }),
    });
    const cube = new ArcanumCube({ ...options, renderer, frameClock: 'external' });
    return { cube, frames, frame: () => frames.at(-1)! };
}

test('Reset Explosion at 2200ms allocates 600/900/700ms and commits the board once', async () => {
    const samples: [string, number][] = [];
    const easing = (phase: string) => (t: number) => {
        samples.push([phase, t]);
        return t;
    };
    const { cube, frames, frame } = inspect({
        plugins: [
            resetExplosion({
                durationMs: 2200,
                distance: [2, 2],
                easing: { explode: easing('explode'), rotate: easing('rotate'), contract: easing('contract') },
            }),
        ],
    });
    await cube.init();
    await cube.twist('R');
    const scrambled = cube.getStickerColors();
    cube.update(0);
    const reset = cube.reset();
    equal(cube.reset(), reset);
    await rejects(cube.twist('U'), /already in progress/);
    cube.update(300);
    equal(frame().reset?.progress, 300 / 2200);
    equal(frame().reset?.poses.size, 27);
    cube.update(600);
    cube.update(1050);
    cube.update(1500);
    cube.update(1850);
    deepEqual(
        samples.map(([phase]) => phase),
        ['explode', 'rotate', 'contract'],
    );
    ok(samples.every(([, progress]) => Math.abs(progress - 0.5) < 1e-10));
    deepEqual(cube.getStickerColors(), scrambled);
    deepEqual(cube.getHistory(), ['R']);
    cube.update(2200);
    await reset;
    equal(cube.isSolved(), true);
    deepEqual(cube.getHistory(), []);
    equal(frame().reset, undefined);
    equal(frames.filter(({ change }) => change?.kind === 'reset').length, 1);
    cube.dispose();
});

test('Reset without a plugin is immediate and zero skips plugin preparation', async () => {
    const zero = definePlugin({
        kind: 'animation',
        target: 'reset',
        apiVersion: 1,
        id: 'zero',
        durationMs: 0,
        prepare() {
            throw new Error('must not run');
        },
    });
    for (const resetAnimation of [undefined, zero, resetExplosion({ durationMs: 0 })]) {
        const { cube, frames } = inspect({ plugins: resetAnimation ? [resetAnimation] : [] });
        await cube.init();
        await cube.twist('R');
        const done = cube.reset();
        equal(cube.isSolved(), true);
        deepEqual(cube.getHistory(), []);
        await done;
        ok(frames.every(({ reset }) => reset === undefined));
        cube.dispose();
    }
    throws(() => resetExplosion({ distance: [5, 4] }), RangeError);
    throws(() => resetExplosion({ durationMs: -1 }), RangeError);
});

test('custom plugins default to 1000ms and Reset Explosion defaults to 2000ms', async () => {
    const elapsed: number[] = [];
    const custom = definePlugin({
        kind: 'animation',
        target: 'reset',
        apiVersion: 1,
        id: 'custom',
        prepare(context: ResetAnimationContext) {
            equal(context.durationMs, 1000);
            equal(context.pieceSpacing, 1.25);
            ok(context.from.colors.some((color, index) => color !== context.to.colors[index]));
            return (sample: ResetAnimationSample) => {
                elapsed.push(sample.elapsedMs);
                return new Map([[2, { position: [1, 2, 3] as const, quaternion: [0, 0, 0, 1] as const }]]);
            };
        },
    });
    const explosion = resetExplosion();
    equal(explosion.durationMs, 2000);
    for (const resetAnimation of [custom, explosion]) {
        const { cube, frame } = inspect({
            plugins: [resetAnimation],
            theme: defaultTheme({ layout: { pieceSpacing: 1.25 } }),
        });
        await cube.init();
        await cube.twist('F');
        cube.update(0);
        const pending = cube.reset();
        const duration = resetAnimation === custom ? 1000 : 2000;
        cube.update(duration / 2);
        equal(frame().reset?.progress, 0.5);
        if (resetAnimation === custom) deepEqual(frame().reset?.poses.get(2)?.position, [1, 2, 3]);
        cube.update(duration - 1);
        equal(cube.isSolved(), false);
        cube.update(duration);
        await pending;
        equal(cube.isSolved(), true);
        cube.dispose();
    }
    deepEqual(elapsed, [500, 999, 1000]);
});

test('a reset interrupts an uncommitted turn and starts from the committed scene pose', async () => {
    const cube = new SceneCube({
        theme: defaultTheme({ layout: { pieceSpacing: 1.1 } }),
        plugins: [
            {
                kind: 'appearance',
                id: 'spacing',
                apiVersion: 1,
                prepare: () => ({ layout: { pieceSpacing: 1.25 } }),
            },
            resetExplosion({ durationMs: 200, distance: [1, 1] }),
        ],
    });
    await cube.init();
    const mesh = inspectModel(cube).pickables.find((object) => object.parent?.position.z === 1.25);
    ok(mesh);
    await cube.twist('R');
    cube.update(0);
    const move = cube.twist('F', { durationMs: 200 });
    cube.update(50);
    const reset = cube.reset();
    cube.update(50);
    await move;
    deepEqual(cube.getHistory(), ['R']);
    cube.update(300);
    await reset;
    equal(cube.isSolved(), true);
    equal(mesh.parent?.position.z, 1.25);
    cube.dispose();
});

test('the explosion orbit maintains radius for opposite positions and lands at the solved pose', () => {
    const cube = new ArcanumCubeCore();
    const to = cube.snapshot();
    const center = to.pieces.find(({ kind, home }) => kind === 'center' && home[0] === 1)!;
    cube.twist('E2');
    const sample = resetExplosion({ distance: [2, 2] }).prepare({
        from: cube.snapshot(),
        to,
        pieceSpacing: 1.2,
        durationMs: 1800,
    });
    const mid = sample({ progress: 10.5 / 22, elapsedMs: (10.5 / 22) * 1800 }).get(center.id)!;
    ok(Math.abs(Math.hypot(...mid.position) - 3.2) < 1e-8);
    ok(Math.abs(mid.position[0]) < 1e-8);
    const end = sample({ progress: 1, elapsedMs: 1800 }).get(center.id)!;
    const position = new Vector3();
    const rotation = new Quaternion();
    createPiecePose(1.2)(center, position, rotation);
    deepEqual(end.position, position.toArray());
    ok(new Quaternion(...end.quaternion).angleTo(rotation) < 1e-8);
});

test('failed Reset animation restores the committed board and unlocks turns', async () => {
    const plugin = definePlugin({
        kind: 'animation',
        target: 'reset',
        apiVersion: 1,
        id: 'broken',
        prepare() {
            return () => {
                throw new Error('sample failed');
            };
        },
    });
    const { cube, frame } = inspect({ plugins: [plugin] });
    await cube.init();
    await cube.twist('R');
    const before = cube.getStickerColors();
    cube.update(0);
    const pending = cube.reset();
    cube.update(100);
    await rejects(pending, /sample failed/);
    equal(frame().reset, undefined);
    deepEqual(cube.getStickerColors(), before);
    deepEqual(cube.getHistory(), ['R']);
    await cube.twist('U');
    deepEqual(cube.getHistory(), ['R', 'U']);
    cube.dispose();
});

test('twist uses the configured time and easing, and explicit zero overrides the duration', async () => {
    const { cube, frame } = inspect({ twist: { durationMs: 200, easing: (t) => t * t } });
    await cube.init();
    cube.update(0);
    const pending = cube.twist('R');
    cube.update(100);
    equal(frame().turn?.fraction, 0.25);
    equal(cube.getHistory().length, 0);
    cube.update(200);
    await pending;
    await cube.twist('U', { durationMs: 0 });
    deepEqual(cube.getHistory(), ['R', 'U']);
    cube.dispose();
});

test('undo animates the inverse and removes its history entry only on completion', async () => {
    const { cube, frame, frames } = inspect({ twist: { easing: (t) => t * t } });
    await cube.undo();
    equal(frames.length, 0);
    await cube.init();
    await cube.twist('R');
    cube.update(0);
    const undo = cube.undo(1, { durationMs: 200 });
    cube.update(100);
    equal(frame().turn?.move, "R'");
    equal(frame().turn?.fraction, 0.25);
    deepEqual(cube.getHistory(), ['R']);
    cube.update(200);
    await undo;
    equal(cube.isSolved(), true);
    deepEqual(cube.getHistory(), []);
    const count = frames.length;
    await cube.undo(1, { durationMs: 200 });
    equal(frames.length, count);
    cube.dispose();
});

test('aborting twist after the last animation frame still discards the uncommitted move', async () => {
    const { cube, frame } = inspect();
    await cube.init();
    await cube.twist('M');
    const before = cube.getStickerColors();
    const controller = new AbortController();
    cube.update(0);
    const turning = cube.twist('R', { durationMs: 420, signal: controller.signal });
    cube.update(420);
    equal(frame().turn?.fraction, 1);
    controller.abort();
    await turning;
    equal(frame().turn, undefined);
    deepEqual(cube.getStickerColors(), before);
    deepEqual(cube.getHistory(), ['M']);
    await cube.twist('R', { signal: controller.signal });
    deepEqual(cube.getHistory(), ['M']);
    await cube.twist('U');
    deepEqual(cube.getHistory(), ['M', 'U']);
    cube.dispose();
});

test('last reset wins, per-call zero skips prepare, and an empty undo respects reset state', async () => {
    const skipped = {
        ...resetExplosion(),
        prepare(): never {
            throw new Error('unexpected prepare');
        },
    };
    const { cube, frame } = inspect({ plugins: [skipped, resetExplosion()] });
    await cube.init();
    cube.update(0);
    const done = cube.reset({ durationMs: 40 });
    await rejects(cube.undo(), /in progress/);
    await rejects(cube.undo(0), /in progress/);
    cube.update(20);
    equal(frame().reset?.progress, 0.5);
    cube.update(40);
    await done;
    await rejects(cube.reset({ durationMs: -1 }), RangeError);
    cube.dispose();
    const immediate = inspect({ plugins: [skipped] });
    await immediate.cube.init();
    await immediate.cube.twist('R');
    await immediate.cube.reset({ durationMs: 0 });
    equal(immediate.cube.historyLength, 0);
    equal(immediate.cube.isSolved(), true);
    immediate.cube.dispose();
});

test('a sequence that rounds to zero milliseconds per move commits without waiting for a frame', async (t) => {
    const { cube, frame } = inspect();
    t.after(() => cube.dispose());
    await cube.init();
    await cube.twist(['U', 'R'], { durationMs: Number.MIN_VALUE });
    equal(frame().change?.kind, 'batch');
    deepEqual(cube.getHistory(), ['U', 'R']);
});

test('instant turns and undo notify once and preserve axis orientation', async () => {
    let calls = 0;
    const { cube, frames, frame } = inspect({ onChange: () => calls++ });
    await cube.init();
    const before = frames.length;
    const core = new ArcanumCubeCore();
    const moves = ['M', 'R', 'E', 'S', 'U'] as const;
    core.twist(moves);
    await cube.twist(moves);
    deepEqual(cube.getSnapshot(), core.snapshot());
    equal(frames.length, before + 1);
    equal(calls, 1);
    const change = frame().change;
    ok(change?.kind === 'batch');
    deepEqual(change.moves, moves);
    await cube.undo(5);
    equal(calls, 2);
    equal(cube.historyLength, 0);
    equal(cube.isSolved(), true);
    cube.dispose();
    await rejects(cube.undo(), /disposed/);
});

test('algorithms require registration, validate scan output and cancel on dispose', async () => {
    const { cube } = inspect();
    await rejects(cube.solve(), /No solver/);
    await rejects(cube.scan({ source: [] }), /No scanner/);
    const scanner = { kind: 'scanner', apiVersion: 1, id: 'test', scan: async () => [] } as const;
    await rejects(cube.scan({ scanner, source: [] }), RangeError);
    const colors = new ArcanumCubeCore();
    colors.twist('R');
    deepEqual(
        await cube.scan({ scanner: { ...scanner, scan: async () => colors.getStickerColors() }, source: [] }),
        colors.getStickerColors(),
    );
    equal(cube.isSolved(), true);
    const pending = cube.scan({
        source: [],
        scanner: {
            ...scanner,
            scan: ({ signal }) =>
                new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason))),
        },
    });
    await rejects(cube.scan({ scanner, source: [] }), /in progress/);
    cube.dispose();
    await rejects(pending, { name: 'AbortError' });
});

test('turn, preview release and reset all skip interpolation without renderer support or a clock', async (t) => {
    for (const options of [
        { frameClock: 'external' as const, supportsAnimation: undefined },
        { frameClock: 'external' as const, supportsAnimation: false },
        { frameClock: undefined, supportsAnimation: true },
    ]) {
        const frames: RenderFrame[] = [];
        const cube = new ArcanumCube({
            frameClock: options.frameClock,
            renderer: definePlugin({
                kind: 'renderer',
                id: 'immediate',
                apiVersion: 1,
                supportsAnimation: options.supportsAnimation,
                capabilities: ['animation'],
                create: () => ({
                    render(_, frame) {
                        frames.push(frame);
                    },
                    dispose() {},
                }),
            }),
            plugins: [
                definePlugin({
                    kind: 'animation',
                    target: 'reset',
                    id: 'no-prepare',
                    apiVersion: 1,
                    prepare() {
                        throw new Error('Immediate reset must skip preparation');
                    },
                }),
            ],
        });
        t.after(() => cube.dispose());
        await cube.init();
        await cube.twist(['U', 'F'], { durationMs: 500 });
        equal(frames.at(-1)?.change?.kind, 'batch');
        const drag = cube.beginTwist()!;
        drag.preview('R', 0.5);
        await drag.release();
        deepEqual(cube.getHistory(), ['U', 'F', 'R']);
        const retreat = cube.beginTwist()!;
        retreat.preview('L', 0.05);
        await retreat.release();
        deepEqual(cube.getHistory(), ['U', 'F', 'R']);
        await cube.reset({ durationMs: 500 });
        equal(frames.at(-1)?.change?.kind, 'reset');
        equal(cube.historyLength, 0);
        ok(cube.isSolved());
        ok(frames.every((frame) => !frame.reset && (!frame.turn || frame.turn.phase === 'preview')));
    }
});
