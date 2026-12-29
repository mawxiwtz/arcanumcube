import { deepStrictEqual, rejects, strictEqual, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { WebGPURenderer } from 'three/webgpu';
import { ArcanumCube } from '../src/index.js';
import type { RendererContext } from '@arcanumcube/arcanumcube/plugin';
import { webgl } from '../src/webgl.js';
import { webgpu } from '../src/webgpu.js';

test('WebGPU advertises the shared renderer capabilities and requires WebGPU by default', async () => {
    const canvas = {} as HTMLCanvasElement;
    const renderer = webgpu({ canvas });
    deepStrictEqual(webgl().supportsAnimation, true);
    deepStrictEqual(renderer.supportsAnimation, true);
    deepStrictEqual(renderer.effectTarget, 'three');
    deepStrictEqual(renderer.capabilities, ['skin', 'geometry', 'animation', 'model', 'morph', 'emissive']);
    const context: RendererContext = {
        getCanvas(supplied) {
            deepStrictEqual(supplied, canvas);
            return canvas;
        },
        signal: new AbortController().signal,
    };
    if (!globalThis.navigator?.gpu) {
        await rejects(async () => renderer.create(context), /unavailable/);
    }
});

test('an external device excludes Three.js WebGL fallback', () => {
    throws(() => webgpu({ device: {} as GPUDevice, allowWebGLFallback: true }), /allowWebGLFallback/);
});

test('two cubes can share a device without taking over error handling or destroying it', async (t) => {
    const handler = t.mock.fn();
    const destroy = t.mock.fn();
    const device = {
        features: new Set(['core-features-and-limits']),
        lost: new Promise(() => {}),
        onuncapturederror: handler,
        destroy,
    } as unknown as GPUDevice;
    const previous = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
    t.after(() => {
        globalThis.ResizeObserver = previous;
    });
    // Run Three.js initialization and disposal, skipping only GPU command encoding.
    const render = t.mock.method(WebGPURenderer.prototype, 'render', function (this: WebGPURenderer) {
        strictEqual('device' in this.backend && this.backend.device, device);
    });
    const makeCube = () =>
        new ArcanumCube({
            renderer: webgpu({ canvas: { clientWidth: 64, clientHeight: 64 } as HTMLCanvasElement, device }),
            frameClock: 'external',
        });
    const first = makeCube();
    const second = makeCube();
    await Promise.all([first.init(), second.init()]);
    strictEqual(render.mock.callCount(), 2);
    strictEqual(device.onuncapturederror, handler);
    const replacement = t.mock.fn();
    device.onuncapturederror = replacement;
    first.dispose();
    second.render();
    strictEqual(render.mock.callCount(), 3);
    second.dispose();
    await new Promise((resolve) => setImmediate(resolve));
    strictEqual(device.onuncapturederror, replacement);
    strictEqual(destroy.mock.callCount(), 0);
});

test('initialization rejects a lost device and restores the empty error handler', async () => {
    const device = {
        features: new Set(),
        lost: Promise.resolve({ reason: 'destroyed' }),
        onuncapturederror: null,
    } as unknown as GPUDevice;
    const cube = new ArcanumCube({ renderer: webgpu({ device, canvas: {} as HTMLCanvasElement }) });
    await rejects(cube.init(), /GPUDevice was lost/);
    strictEqual(device.onuncapturederror, null);
    cube.dispose();
});
