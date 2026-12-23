import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ArcanumCubeCore, FACES, getStickerIndex, getStickerLocation } from '@arcanumcube/core';
import type { Color } from '@arcanumcube/core';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import type { RendererPlugin } from '@arcanumcube/arcanumcube/plugin';
import { DEFAULT_FACE_COLORS, facePalette, stickerIndex } from '../src/scan-cube.js';
import { CubeTracker } from '../src/scan-tracker.js';
import { createStickerNetProjection } from '../src/scan-view.js';
import { detectFaces, pixelFeatures, sampleCPU, samplePositions, unpackSamples } from '../src/scan-vision.js';
import { toStickerColors } from '../src/scan.js';
import type { ScanSnapshot } from '../src/scan.js';
import { renderScanFrame, scannedScramble } from './scan-fixture.js';
import { solve } from '@arcanumcube/plugin-solver-kociemba/solver';

test('scan display retains colors on hidden faces, with a rollback option', () => {
    const project = createStickerNetProjection(true);
    const legacy = createStickerNetProjection(false);
    const result = new CubeTracker(facePalette(DEFAULT_FACE_COLORS)).update([]);
    const initial: ScanSnapshot = {
        ...result,
        status: 'scanning',
        backend: 'cpu',
        error: null,
        confirmed: 1,
        cubeAcquired: true,
        stickers: [1, ...result.stickers.slice(1)],
        observed: [1, ...result.observed.slice(1)],
        confidence: [1, ...result.confidence.slice(1)],
        visibleFaces: ['U'],
    };
    project(initial);
    legacy(initial);
    const revised: ScanSnapshot = {
        ...initial,
        visibleFaces: ['F'],
        stickers: [null, 2, ...result.stickers.slice(2)],
        observed: result.observed,
        confidence: result.confidence,
    };
    assert.deepEqual(project(revised).slice(0, 2), [
        { color: 1, observed: true, lowConfidence: false, retained: true },
        { color: 2, observed: false, lowConfidence: true, retained: false },
    ]);
    assert.equal(legacy(revised)[0].color, null);

    const changed: ScanSnapshot = { ...revised, stickers: [3, 4, ...result.stickers.slice(2)] };
    assert.deepEqual(
        project(changed)
            .slice(0, 2)
            .map(({ color, retained }) => [color, retained]),
        [
            [1, true],
            [2, true],
        ],
    );
    assert.equal(project({ ...changed, visibleFaces: ['U'] })[0].color, 3);
    project(initial);
    assert.equal(project({ ...changed, status: 'complete' })[0].color, 3);
    project(initial);
    assert.equal(project({ ...revised, ...result })[0].color, null);
});

test('scanner storage and all four camera rotations use core face indices', () => {
    const clockwise = [2, 5, 8, 1, 4, 7, 0, 3, 6];
    for (const [faceNumber, face] of FACES.entries()) {
        for (let cell = 0; cell < 9; cell++) {
            for (let turns = 0, target = cell; turns < 4; turns++, target = clockwise[target]) {
                const { position } = getStickerLocation(faceNumber * 9 + target);
                assert.equal(stickerIndex(face, cell, turns), getStickerIndex(position, face));
            }
        }
    }
    assert.deepEqual(getStickerLocation(stickerIndex('U', 0)).position, [-1, 1, -1]);
});

test('recognizes a non-symmetric scramble from perspective frames in core order and solves it', async () => {
    const expected = scannedScramble();
    const palette = facePalette({ ...DEFAULT_FACE_COLORS, U: 'Yellow', D: 'White' });
    const captured = expected.map((color) => palette[color]);
    const tracker = new CubeTracker(palette, true);
    let result = tracker.update([]);
    for (let frame = 0; frame < 100 && result.validation !== 'valid'; frame++) {
        const { rgba, width, height } = renderScanFrame(frame * 0.14 - 0.73, Math.cos(frame * 0.07) * 0.66, captured);
        const geometry = detectFaces(pixelFeatures(rgba, width), width, height);
        result = tracker.update(unpackSamples(geometry, sampleCPU(rgba, samplePositions(geometry, width, height))));
    }
    assert.equal(result.validation, 'valid');
    assert.deepEqual(result.stickers, captured);
    const decoded = toStickerColors(result.stickers);
    assert.deepEqual(decoded, expected);
    const cube = ArcanumCubeCore.fromStickerColors(decoded);
    cube.twist(await solve(cube.getStickerColors()));
    assert.ok(cube.isSolved());
});

test('loading a scan validates first, clears history, and notifies the existing renderer', async () => {
    const changes: Color[][] = [];
    const notifications: Color[][] = [];
    const cube = new ArcanumCube<RendererPlugin>({
        onChange(snapshot) {
            notifications.push([...snapshot.colors]);
        },
        renderer: {
            kind: 'renderer',
            apiVersion: 1,
            id: 'test',
            create() {
                return {
                    render(snapshot, frame) {
                        if (frame.change?.kind === 'load') changes.push([...snapshot.colors]);
                    },
                    dispose() {},
                };
            },
        },
    });
    await cube.init();
    await cube.twist('M');
    const opening = cube.getStickerColors();
    assert.throws(() => cube.loadStickerColors([]), RangeError);
    assert.deepEqual(cube.getStickerColors(), opening);
    assert.deepEqual(cube.getHistory(), ['M']);
    const expected = scannedScramble();
    cube.loadStickerColors(expected);
    assert.deepEqual(cube.getStickerColors(), expected);
    assert.deepEqual(cube.getHistory(), []);
    assert.deepEqual(notifications.at(-1), expected);
    assert.deepEqual(changes, [expected]);
    cube.dispose();
});

test('standalone scanner accepts RGBA without a document, validates dimensions and handles cancellation', async () => {
    const { scan, createScanSession } = await import('../src/index.js');
    const session = createScanSession();
    await assert.rejects(session.process({ width: 2, height: 2, data: new Uint8ClampedArray(4) }), RangeError);
    session.dispose();
    await assert.rejects(scan({ source: [], signal: AbortSignal.abort() }), { name: 'AbortError' });
    await assert.rejects(scan({ source: [] }), /Incomplete/);
    const expected = scannedScramble();
    const palette = facePalette({ ...DEFAULT_FACE_COLORS, U: 'Yellow', D: 'White' });
    const captured = expected.map((color) => palette[color]);
    function* frames() {
        for (let i = 0; i < 100; i++) {
            const { rgba, width, height } = renderScanFrame(i * 0.14 - 0.73, Math.cos(i * 0.07) * 0.66, captured);
            yield { data: rgba, width, height };
        }
    }
    assert.deepEqual(
        await scan({
            source: frames(),
            faceColors: { ...DEFAULT_FACE_COLORS, U: 'Yellow', D: 'White' },
            backend: 'cpu',
        }),
        expected,
    );
});
