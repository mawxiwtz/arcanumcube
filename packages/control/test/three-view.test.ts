import { equal } from 'node:assert/strict';
import { test } from 'node:test';
import { ArcanumCube, definePlugin } from '@arcanumcube/arcanumcube';
import { CubeControls } from '../src/three.js';
import { createThreeView } from '@arcanumcube/arcanumcube/three';
import { createPointerCanvas } from '../../arcanumcube/test/pointer-canvas.js';

test('the standalone Three view commits fast mouse drags exactly once in either release order', async (t) => {
    const surface = createPointerCanvas(320, 320);
    const { canvas } = surface;
    const window = canvas.ownerDocument.defaultView!;
    const globals = {
        requestAnimationFrame: window.requestAnimationFrame,
        cancelAnimationFrame: window.cancelAnimationFrame,
        ResizeObserver: class {
            observe() {}
            disconnect() {}
        },
    };
    for (const [name, value] of Object.entries(globals)) {
        const original = Object.getOwnPropertyDescriptor(globalThis, name);
        Object.defineProperty(globalThis, name, { configurable: true, value });
        t.after(() => {
            if (original) Object.defineProperty(globalThis, name, original);
            else Reflect.deleteProperty(globalThis, name);
        });
    }

    const cube = new ArcanumCube({
        twist: { settleDurationMs: 0 },
        renderer: definePlugin({
            kind: 'renderer',
            id: 'test',
            apiVersion: 1,
            modelFormats: ['three'],
            create: (context) =>
                createThreeView({ canvas }, context, { setSize() {}, setPixelRatio() {}, render() {}, dispose() {} }),
        }),
    });
    await cube.init();
    const controls = new CubeControls(cube);
    function pointer(target: EventTarget, type: string, clientX: number, buttons: number) {
        target.dispatchEvent(
            Object.assign(new Event(type, { cancelable: true }), {
                pointerId: 1,
                pointerType: 'mouse',
                button: 0,
                buttons,
                clientX,
                clientY: 160,
            }),
        );
    }
    try {
        // Only pointerup crosses the threshold. The subsequent capture loss is redundant.
        pointer(canvas, 'pointerdown', 160, 1);
        pointer(window, 'pointermove', 166, 1);
        pointer(window, 'pointerup', 328, 0);
        pointer(canvas, 'lostpointercapture', 160, 0);
        await new Promise<void>((resolve) => setImmediate(resolve));
        surface.runFrame(10);
        equal(controls.active, false);
        equal(cube.historyLength, 1);

        // When capture ends first, commit the raw motion without waiting for pointerup.
        pointer(canvas, 'pointerdown', 160, 1);
        pointer(window, 'pointerrawupdate', 328, 1);
        pointer(canvas, 'lostpointercapture', 160, 0);
        await new Promise<void>((resolve) => setImmediate(resolve));
        surface.runFrame(10);
        equal(controls.active, false);
        equal(cube.historyLength, 2);
        pointer(window, 'pointerup', 328, 0);
        equal(cube.historyLength, 2);
    } finally {
        controls.dispose();
        cube.dispose();
    }
});
