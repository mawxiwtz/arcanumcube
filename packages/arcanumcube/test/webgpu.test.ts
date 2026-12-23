import { deepStrictEqual, rejects } from 'node:assert/strict';
import { test } from 'node:test';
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
