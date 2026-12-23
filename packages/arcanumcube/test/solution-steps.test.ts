import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ArcanumCubeCore } from '@arcanumcube/core';
import { SolutionSteps } from '../demo/solution-steps.js';
import { ArcanumCube, definePlugin } from '../src/index.js';
import type { RenderFrame } from '../src/index.js';

test('step navigation preserves the opening stickers and undo history', async () => {
    const cube = new ArcanumCubeCore();
    cube.twist(['M', 'U2']);
    const opening = cube.getStickerColors();
    const selected: number[] = [];
    const steps = new SolutionSteps(
        {
            getHistory: () => cube.getHistory(),
            async twist(moves) {
                cube.twist(moves);
            },
            async undo(count) {
                cube.undo(count);
            },
        },
        ['U2', "M'", 'R2'],
        (index) => {
            selected.push(index);
            if (index === 0) steps.jump(2);
            else if (index === 2) steps.jump(1);
            else steps.exit();
        },
    );
    await steps.run();
    assert.deepEqual(selected, [0, 2, 1]);
    assert.deepEqual(cube.getStickerColors(), opening);
    assert.deepEqual(cube.getHistory(), ['M', 'U2']);
});

test('step skips a partially animated turn without advancing the frame clock', async () => {
    let frame: RenderFrame | undefined;
    const cube = new ArcanumCube({
        frameClock: 'external',
        renderer: definePlugin({
            id: 'inspect-step',
            kind: 'renderer',
            apiVersion: 1,
            supportsAnimation: true,
            create: () => ({
                render(_snapshot, next) {
                    frame = next;
                },
                dispose() {},
            }),
        }),
    });
    await cube.init();
    await cube.twist('M');
    const opening = cube.getStickerColors();
    const selected: number[] = [];
    const steps = new SolutionSteps(cube, ['U', 'R', 'B', 'F'], (index) => selected.push(index));
    const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
    cube.update(0);
    const running = steps.run();
    try {
        cube.update(100);
        assert.equal(frame?.turn?.move, 'U');
        assert.deepEqual(cube.getHistory(), ['M']);

        steps.next();
        steps.next();
        await settle();
        assert.deepEqual(selected, [0, 2]);
        assert.deepEqual(cube.getHistory(), ['M', 'U', 'R']);
        cube.update(200);
        assert.equal(frame?.turn?.move, 'B');

        steps.next();
        steps.next();
        await settle();
        assert.deepEqual(selected, [0, 2, 3]);
        assert.equal(steps.hasNext, false);
        assert.deepEqual(cube.getHistory(), ['M', 'U', 'R', 'B']);

        steps.jump(0);
        await settle();
        assert.deepEqual(selected, [0, 2, 3, 0]);
        assert.equal(steps.hasNext, true);
        assert.deepEqual(cube.getStickerColors(), opening);
        cube.update(220);
        assert.equal(frame?.turn?.move, 'U');

        steps.exit();
        await settle();
        assert.equal(frame?.turn, undefined);
        assert.deepEqual(cube.getHistory(), ['M']);
        assert.deepEqual(cube.getStickerColors(), opening);
        await running;
    } finally {
        steps.exit();
        cube.dispose();
    }
});
