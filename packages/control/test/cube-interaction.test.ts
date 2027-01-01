import { CubeControls } from '../src/three.js';
import { createCelestiaAdapter } from '../../arcanumcube/demo/celestia-adapter.js';
import { deepEqual, equal, notEqual } from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { PerspectiveCamera } from 'three';
import { CelestiaControls } from '@moonglow/celestia-controls/three';
import { ArcanumCube } from '../../arcanumcube/test/scene-cube.js';
import { createPointerCanvas } from '../../arcanumcube/test/pointer-canvas.js';

interface PointerOptions extends PointerEventInit {
    getCoalescedEvents?: () => Partial<PointerEvent>[];
}

async function setup(t: TestContext, pointerType = 'mouse') {
    const surface = createPointerCanvas(320, 320);
    const { canvas } = surface;
    const camera = new PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.z = 9;
    const cube = new ArcanumCube();
    const controls = new CelestiaControls(camera, canvas);
    const input = new CubeControls({ canvas, camera, cubes: [cube], autoConnect: false });
    controls.addInputHandler(createCelestiaAdapter(input));
    t.after(() => {
        controls.dispose();
        input.dispose();
        cube.dispose();
    });
    await cube.init();
    cube.update(0);
    function pointer(type: string, x: number, y = 100, options: PointerOptions = {}) {
        canvas.dispatchEvent(
            Object.assign(new Event(type, { cancelable: true }), {
                pointerId: 1,
                pointerType,
                button: 0,
                buttons: type === 'pointerdown' || type === 'pointermove' ? 1 : 0,
                ...options,
                clientX: x,
                clientY: y,
            }),
        );
    }
    async function finishTurn() {
        cube.update(10);
        cube.update(500);
        await new Promise<void>((resolve) => setImmediate(resolve));
    }
    return { surface, camera, cube, controls, input, pointer, finishTurn };
}

test('cube drags cancel or commit a face turn while background drags orbit', async (t) => {
    const { surface, input, camera, cube, controls, pointer, finishTurn } = await setup(t);
    for (const end of ['pointercancel', 'pointerup']) {
        pointer('pointerdown', 160);
        pointer('pointermove', 225);
        equal(input.active, true);
        cube.update(1);
        pointer(end, 225);
        deepEqual(camera.position.toArray(), [0, 0, 9]);
        if (end === 'pointercancel') equal(cube.historyLength, 0);
    }
    await finishTurn();
    equal(cube.historyLength, 1);
    controls.enableRoll = true;
    pointer('pointerdown', 160, 100, { altKey: true });
    pointer('pointermove', 220, 160);
    pointer('pointerup', 220, 160);
    equal(surface.pendingFrames, 0);
    equal(cube.historyLength, 1);
    equal(Math.round(camera.up.x), -1);
    pointer('pointerdown', 5, 5);
    pointer('pointermove', 50, 5);
    pointer('pointerup', 50, 5);
    notEqual(camera.position.y, 0);
});

for (const end of ['pointerup', 'lostpointercapture']) {
    test(`a fast 90° mouse drag ending with ${end} commits the same twist as a slow drag`, async (t) => {
        // 168 px on a 320 px canvas gives about 90° with the current drag scale.
        const slow = await setup(t);
        slow.pointer('pointerdown', 160);
        slow.pointer('pointermove', 328);
        slow.cube.update(1);
        slow.pointer('pointerup', 328);
        await slow.finishTurn();
        equal(slow.cube.historyLength, 1);

        const fast = await setup(t);
        fast.pointer('pointerdown', 160);
        const time = performance.now();
        // The final position is only in the raw samples. An older pointermove
        // and a stale release position arrive before the first preview frame.
        fast.pointer('pointerrawupdate', 166, 100, {
            getCoalescedEvents: () => [
                { clientX: 166, clientY: 100, timeStamp: time },
                { clientX: 328, clientY: 100, timeStamp: time + 1 },
            ],
        });
        fast.pointer('pointermove', 166, 100, {
            getCoalescedEvents: () => [{ clientX: 166, clientY: 100, timeStamp: time }],
        });
        fast.pointer(end, 166);
        equal(fast.surface.pendingFrames, 0);
        await fast.finishTurn();
        deepEqual(fast.cube.getHistory(), slow.cube.getHistory());
    });
}

for (const pointerType of ['mouse', 'touch']) {
    test(pointerType + ' crosses the threshold at pointerup before the first preview frame', async (t) => {
        const { surface, input, cube, pointer, finishTurn } = await setup(t, pointerType);
        pointer('pointerdown', 160);
        pointer('pointermove', 166);
        equal(input.active, true);
        pointer('pointerup', 328);
        equal(surface.pendingFrames, 0);
        await finishTurn();
        equal(cube.historyLength, pointerType === 'mouse' ? 1 : 0);
    });
}

for (const { pointerType, buttons, turns } of [
    { pointerType: 'mouse', buttons: 0, turns: 1 },
    { pointerType: 'mouse', buttons: 1, turns: 0 },
    { pointerType: 'touch', buttons: 0, turns: 0 },
]) {
    test(`${pointerType} loses capture before pointerup with buttons=${buttons}`, async (t) => {
        const { surface, input, cube, pointer, finishTurn } = await setup(t, pointerType);
        pointer('pointerdown', 160);
        pointer('pointermove', 328);
        equal(input.active, true);
        pointer('lostpointercapture', 160, 100, { buttons });
        equal(surface.pendingFrames, 0);
        pointer('pointerup', 328);
        await finishTurn();
        equal(cube.historyLength, turns);
    });
}
