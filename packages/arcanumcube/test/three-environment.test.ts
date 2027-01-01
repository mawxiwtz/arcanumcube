import { equal, ok, rejects } from 'node:assert/strict';
import { test } from 'node:test';
import {
    DataTexture,
    DataUtils,
    EquirectangularReflectionMapping,
    HalfFloatType,
    SRGBColorSpace,
    Texture,
    TextureLoader,
} from 'three';
import { loadSurfaceEnvironment, reflectionEnvironmentUrl } from '../src/three.js';

test('built-in reflections share one HDR texture per model and dispose it once', async () => {
    const env = await loadSurfaceEnvironment(
        new AbortController().signal,
        reflectionEnvironmentUrl,
        reflectionEnvironmentUrl,
    );
    const map = env.body;
    ok(map instanceof DataTexture);
    equal(map, env.sticker);
    equal(map.mapping, EquirectangularReflectionMapping);
    equal(map.type, HalfFloatType);
    ok(map.image.data instanceof Uint16Array && map.image.data.some((value) => DataUtils.fromHalfFloat(value) > 1));
    let count = 0;
    map.addEventListener('dispose', () => count++);
    env.dispose();
    env.dispose();
    equal(count, 1);
});

test('omitted surfaces stay unset and image URLs work alongside HDR', async (t) => {
    const signal = new AbortController().signal;
    const empty = await loadSurfaceEnvironment(signal);
    equal(empty.body, null);
    equal(empty.sticker, null);
    empty.dispose();
    const image = new Texture();
    t.mock.method(TextureLoader.prototype, 'loadAsync', async () => image);
    const env = await loadSurfaceEnvironment(signal, '/studio.png', reflectionEnvironmentUrl);
    equal(env.body, image);
    equal(image.colorSpace, SRGBColorSpace);
    ok(env.sticker instanceof DataTexture);
    env.dispose();
});

test('failure or cancellation releases the generated HDR texture', async (t) => {
    const dispose = t.mock.method(DataTexture.prototype, 'dispose');
    const controller = new AbortController();
    t.mock.method(TextureLoader.prototype, 'loadAsync', async (url: string) => {
        if (url === '/missing.png') throw new Error('missing');
        controller.abort();
        return new Texture();
    });
    await rejects(loadSurfaceEnvironment(controller.signal, reflectionEnvironmentUrl, '/missing.png'), /missing/);
    equal(dispose.mock.callCount(), 1);
    await rejects(loadSurfaceEnvironment(controller.signal, reflectionEnvironmentUrl, '/cancel.png'), {
        name: 'AbortError',
    });
    equal(dispose.mock.callCount(), 2);
});
