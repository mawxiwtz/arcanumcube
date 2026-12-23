import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ArcanumCubeCore } from '@arcanumcube/core';
import type { FrameAppearance } from '@arcanumcube/arcanumcube/plugin';
import { Color, Mesh, MeshBasicMaterial, MeshStandardMaterial, Scene } from 'three';
import { glowEffect } from '../src/index.js';
import { createGlowMask } from '../src/sources.js';

const previous: FrameAppearance = { cube: [], pieces: new Map(), morphs: new Map(), emission: new Map() };

async function animation(options?: Parameters<typeof glowEffect>[0]) {
    const layer = await glowEffect(options).prepare({ signal: new AbortController().signal });
    return layer.animations![0];
}

test('normal Glow marks all 54 stickers and skips the axis', async () => {
    const snapshot = new ArcanumCubeCore().snapshot();
    const hook = await animation();
    const emissions = hook.sample({ snapshot, timeMs: 0 }, previous)!.emission!;
    const values = [...emissions.values()].flatMap((entries) => [...entries.values()]);
    assert.equal(values.length, 54);
    assert.ok(
        values.every(
            ({ color, intensity, baseColorMix, bloom }) =>
                color === 0xffffff && intensity === 0.07 && baseColorMix === 1 && bloom,
        ),
    );
    const axis = snapshot.pieces.find(({ kind }) => kind === 'axis')!;
    assert.ok(!emissions.has(axis.id));
});

test('the solved glow pulses, decays to its baseline and does not restart on redraw', async () => {
    const cube = new ArcanumCubeCore();
    const hook = await animation({ stickerIntensity: 1 });
    const glow = (timeMs: number, id?: number) => {
        const change =
            id === undefined
                ? undefined
                : { kind: 'turn' as const, id, move: 'U' as const, axis: 1 as const, layer: 1 };
        const emissions = hook.sample({ timeMs, change, snapshot: cube.snapshot() }, previous)!.emission!;
        return [...emissions.values().next().value!.values()][0].intensity;
    };
    assert.equal(glow(0), 1);
    cube.twist('U');
    assert.equal(glow(10, 1), 1);
    cube.undo();
    assert.ok(glow(20, 2) > 1);
    assert.ok(glow(110) > glow(290));
    assert.equal(glow(1820, 2), 1);
    assert.equal(glow(2000), 1);
});

test('axis Glow is modulated throughout animated Reset and is cleared at commit', async () => {
    const snapshot = new ArcanumCubeCore().snapshot();
    const axis = snapshot.pieces.find(({ kind }) => kind === 'axis')!;
    const hook = await animation({ stickerIntensity: 0, axisIntensity: 4, axisColor: 0x7755ff });
    const samples = (progress: number) =>
        hook.sample({ snapshot, timeMs: 500, reset: { progress, poses: new Map() } }, previous)!.emission!;
    const body = (progress: number) => samples(progress).get(axis.id)!.get('body')!;
    assert.equal(body(0).color, 0x7755ff);
    assert.equal(body(0).intensity, 2.4);
    assert.equal(body(0.5).intensity, 4);
    assert.equal(body(1).intensity, body(0).intensity);
    const levels = Array.from({ length: 11 }, (_, index) => body(index / 10).intensity);
    assert.ok(levels.slice(0, 6).every((level, i) => i === 0 || level > levels[i - 1]));
    assert.ok(levels.slice(6).every((level, i) => level < levels[i + 5]));
    assert.equal(samples(1).size, 1);
    assert.equal(hook.sample({ snapshot, timeMs: 600, change: { kind: 'reset', id: 1 } }, previous)!.emission!.size, 0);
});

test('Glow rejects invalid intensities and RGB colors', () => {
    assert.throws(() => glowEffect({ stickerIntensity: -1 }), RangeError);
    assert.throws(() => glowEffect({ axisIntensity: Infinity }), RangeError);
    assert.throws(() => glowEffect({ axisColor: 0x1000000 }), RangeError);
});

test('the glow mask retains opaque occluders and the coverage of translucent surfaces', () => {
    const scene = new Scene();
    const background = new Color(0xffffff);
    scene.background = background;
    const body = new Mesh(undefined, new MeshStandardMaterial());
    const gel = new Mesh(undefined, new MeshStandardMaterial({ opacity: 0.5, transparent: true, depthWrite: false }));
    const sticker = new Mesh(
        undefined,
        new MeshStandardMaterial({
            emissive: 0xff0000,
            emissiveIntensity: 0.2,
            opacity: 0.8,
            transparent: true,
            depthWrite: false,
        }),
    );
    sticker.material.userData.arcanumcubeBloom = true;
    const originals = [body.material, gel.material, sticker.material];
    scene.add(body, gel, sticker);
    const mask = createGlowMask(() => new MeshBasicMaterial({ toneMapped: false }));

    try {
        assert.throws(
            () =>
                mask.draw(scene, 1, () => {
                    assert.equal(scene.background, null);
                    assert.equal(body.material.depthWrite, true);
                    assert.equal(body.material.opacity, 1);
                    assert.equal(body.material.color.getHex(), 0);
                    assert.equal(gel.material.transparent, true);
                    assert.equal(gel.material.depthWrite, false);
                    assert.equal(gel.material.opacity, 0.5);
                    assert.equal(sticker.material.opacity, 0.8);
                    assert.equal(sticker.material.color.r, 0.2);
                    throw new Error('render failed');
                }),
            /render failed/,
        );
        assert.deepEqual([body.material, gel.material, sticker.material], originals);
        assert.equal(scene.background, background);
    } finally {
        mask.dispose();
        for (const material of originals) material.dispose();
    }
});
