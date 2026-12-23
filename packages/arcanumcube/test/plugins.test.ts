import { deepStrictEqual, equal, rejects } from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { squareShape } from '../src/square-shape.js';
import { ArcanumCube } from '../src/index.js';
import { defineEffectPlugin, definePlugin } from '../src/plugin.js';

test('a renderer can return a string in Node and commit or cancel preview turns', async () => {
    let disposed = 0;
    const renderer = definePlugin({
        kind: 'renderer',
        id: 'external-output',
        apiVersion: 1,
        create() {
            return {
                render: (snapshot) => 'colors: ' + snapshot.colors.join(''),
                dispose: () => {
                    disposed++;
                },
            };
        },
    });
    const cube = new ArcanumCube({ renderer });
    await cube.init();
    const solved: string = cube.render();
    equal(solved.startsWith('colors: '), true);
    const first = cube.beginTwist()!;
    equal(first.preview('R', 0.1).pastCommitThreshold, false);
    equal(cube.render(), solved);
    await first.release();
    deepStrictEqual(cube.getHistory(), []);
    const second = cube.beginTwist()!;
    second.preview('R', 0.4);
    await second.release();
    deepStrictEqual(cube.getHistory(), ['R']);
    equal(cube.isSolved(), false);
    await cube.undo();
    equal(cube.render(), solved);
    cube.dispose();
    cube.dispose();
    equal(disposed, 1);
});

test('extension selection passes skin, shape and ordered effects to the renderer', async () => {
    const renderer = definePlugin({
        kind: 'renderer',
        id: 'external',
        apiVersion: 1,
        capabilities: ['skin', 'geometry', 'animation'],
        create(context) {
            return {
                render: (snapshot, frame) => [
                    context.skin?.bodyColor,
                    context.geometry?.piece(snapshot.pieces[0])?.positions.length,
                    frame.effects.get(0)?.map((effect) => effect.scale),
                ],
                dispose() {},
            };
        },
    });
    const skin = definePlugin({
        kind: 'skin',
        id: 'palette',
        apiVersion: 1,
        create: () => ({ bodyColor: 42, stickerColors: [0, 1, 2, 3, 4, 5] }),
    });
    const geometry = definePlugin({
        kind: 'geometry',
        id: 'shape',
        apiVersion: 1,
        piece: () => ({
            positions: new Float32Array(3),
            normals: new Float32Array([0, 1, 0]),
            indices: new Uint16Array(),
        }),
        sticker: () => undefined,
    });
    const first = definePlugin({
        kind: 'animation',
        target: 'piece',
        id: 'first',
        apiVersion: 1,
        sample: () => ({ scale: [2, 2, 2] }),
    });
    const second = definePlugin({
        kind: 'animation',
        target: 'piece',
        id: 'second',
        apiVersion: 1,
        sample: () => ({ scale: [3, 3, 3] }),
    });
    const cube = new ArcanumCube({
        renderer,
        plugins: [skin, geometry, second, first],
    });
    await cube.init();
    deepStrictEqual(cube.render(0), [
        42,
        3,
        [
            [3, 3, 3],
            [2, 2, 2],
        ],
    ]);
    cube.dispose();
});

function mockAnimationClock(t: TestContext) {
    const callbacks = new Map<number, FrameRequestCallback>();
    let id = 0;
    const originalRequest = Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame');
    const originalCancel = Object.getOwnPropertyDescriptor(globalThis, 'cancelAnimationFrame');
    Object.defineProperty(globalThis, 'requestAnimationFrame', {
        configurable: true,
        value: (callback: FrameRequestCallback) => {
            callbacks.set(++id, callback);
            return id;
        },
    });
    Object.defineProperty(globalThis, 'cancelAnimationFrame', {
        configurable: true,
        value: (request: number) => callbacks.delete(request),
    });
    t.after(() => {
        if (originalRequest) Object.defineProperty(globalThis, 'requestAnimationFrame', originalRequest);
        else Reflect.deleteProperty(globalThis, 'requestAnimationFrame');
        if (originalCancel) Object.defineProperty(globalThis, 'cancelAnimationFrame', originalCancel);
        else Reflect.deleteProperty(globalThis, 'cancelAnimationFrame');
    });

    return callbacks;
}

test('idle rendering is independent of timed turns and respects the chosen clock', async (t) => {
    const callbacks = mockAnimationClock(t);
    for (const frameClock of [undefined, 'external'] as const) {
        const times: number[] = [];
        const cube = new ArcanumCube({
            frameClock,
            renderer: definePlugin({
                kind: 'renderer',
                id: 'continuous',
                apiVersion: 1,
                supportsAnimation: false,
                create: () => ({
                    continuous: true,
                    render(_, frame) {
                        times.push(frame.timeMs);
                    },
                    dispose() {},
                }),
            }),
        });
        await cube.init();
        times.length = 0;
        if (frameClock === 'external') {
            equal(callbacks.size, 0);
            cube.update(123);
            cube.update(123);
        } else {
            equal(callbacks.size, 1);
            const [id, draw] = [...callbacks][0];
            callbacks.delete(id);
            draw(123);
            equal(callbacks.size, 1);
        }
        deepStrictEqual(times, [123]);
        await cube.twist('R', { durationMs: 300 });
        deepStrictEqual(cube.getHistory(), ['R']);
        cube.dispose();
        equal(callbacks.size, 0);
    }
});

test('reset cancels a scheduled turn and prevents a stale commit', async (t) => {
    const callbacks = mockAnimationClock(t);
    const renderer = definePlugin({
        kind: 'renderer',
        id: 'fake',
        apiVersion: 1,
        supportsAnimation: true,
        create() {
            return { render() {}, dispose() {} };
        },
    });
    const cube = new ArcanumCube({ renderer });
    await cube.init();
    equal(callbacks.size, 0);
    const moving = cube.twist(['R', 'U'], { durationMs: 200 });
    equal(callbacks.size, 1);
    await rejects(cube.twist('F'), /already in progress/);
    await cube.reset();
    equal(callbacks.size, 0);
    await moving;
    deepStrictEqual(cube.getHistory(), []);
    equal(cube.isSolved(), true);
    cube.dispose();
});

test('the host passes orientation mode through when loading colors', () => {
    const renderer = definePlugin({
        kind: 'renderer',
        id: 'static',
        apiVersion: 1,
        create() {
            return { render() {}, dispose() {} };
        },
    });
    const normal = new ArcanumCube({ renderer });
    const oriented = new ArcanumCube({
        renderer,
        oriented: true,
        colors: normal.getStickerColors(),
    });
    equal(oriented.oriented, true);
    equal(normal.isSolved(), true);
    equal(oriented.isSolved(), false);
});

test('the host passes the selected model to a compatible renderer', async () => {
    const model = definePlugin({
        kind: 'model',
        id: 'sample',
        apiVersion: 1,
        format: 'test',
        prepare() {
            return { build: () => 'model', dispose() {} };
        },
    });
    const renderer = definePlugin({
        kind: 'renderer',
        id: 'text-model',
        apiVersion: 1,
        capabilities: ['model'],
        modelFormats: ['test'],
        async create(context) {
            const builder = await context.model!.prepare(context);
            return { render: (snapshot) => builder.build(snapshot), dispose: () => builder.dispose() };
        },
    });
    const valid = new ArcanumCube({ renderer, plugins: [model] });
    await valid.init();
    equal(valid.render(), 'model');
    valid.dispose();

    const incompatible = { ...model, format: 'different-format' };
    const invalid = new ArcanumCube({ renderer, plugins: [incompatible] });
    await rejects(invalid.init(), /does not support model format different-format/);
});

test('omitting renderer tries WebGPU before WebGL', async () => {
    const attempts: string[] = [];
    const cube = new ArcanumCube({
        canvasFactory(id) {
            attempts.push(id);
            throw new Error('Canvas unavailable');
        },
    });
    await rejects(cube.init(), /webgpu: Canvas unavailable; webgl: Canvas unavailable/);
    deepStrictEqual(attempts, ['webgpu', 'webgl']);
    equal(cube.rendererId, undefined);
});

test('a failed initial draw disposes its renderer before the fallback is created', async () => {
    const calls: string[] = [];
    const first = definePlugin({
        kind: 'renderer',
        apiVersion: 1,
        id: 'first',
        create() {
            calls.push('first.create');
            return {
                render() {
                    throw new Error('Initial draw failed');
                },
                dispose() {
                    calls.push('first.dispose');
                },
            };
        },
    });
    const second = definePlugin({
        kind: 'renderer',
        apiVersion: 1,
        id: 'second',
        create() {
            calls.push('second.create');
            return {
                render: () => 'fallback',
                dispose() {
                    calls.push('second.dispose');
                },
            };
        },
    });
    const cube = new ArcanumCube({
        renderer: [first, second],
    });
    await cube.init();
    equal(cube.rendererId, 'second');
    equal(cube.render(), 'fallback');
    cube.dispose();
    deepStrictEqual(calls, ['first.create', 'first.dispose', 'second.create', 'second.dispose']);
});

test('themes and plugins layer appearance and chain whole-cube and piece animations', async () => {
    const renderer = definePlugin({
        kind: 'renderer',
        apiVersion: 1,
        id: 'inspect',
        capabilities: ['skin', 'geometry', 'animation', 'emissive'],
        create(context) {
            return {
                render(snapshot, frame) {
                    return {
                        skin: context.skin,
                        body: context.geometry?.piece(snapshot.pieces[0])?.positions,
                        sticker: context.geometry?.sticker(0),
                        appearance: frame.appearance,
                    };
                },
                dispose() {},
            };
        },
    });
    const cube = new ArcanumCube({
        renderer,
        theme: {
            kind: 'theme',
            apiVersion: 1,
            id: 'sample',
            prepare: () => ({
                skin: { bodyColor: 1, roughness: 0.5 },
                geometry: {
                    piece: () => ({
                        positions: new Float32Array(3),
                        normals: new Float32Array([0, 1, 0]),
                        indices: new Uint16Array(),
                    }),
                },
                animations: [
                    {
                        sample: () => ({ cube: { position: [1, 0, 0] } }),
                    },
                ],
            }),
        },
        plugins: [
            {
                kind: 'appearance',
                apiVersion: 1,
                id: 'overlay',
                prepare: () => ({
                    skin: { bodyColor: 2 },
                    geometry: { piece: () => undefined },
                    animations: [
                        {
                            sample({ timeMs }, previous) {
                                equal(previous.cube.length, 1);
                                return timeMs !== 0
                                    ? {
                                          pieces: new Map([[0, { position: [0, 1, 0] }]]),
                                          emission: new Map([
                                              [0, new Map([['body', { color: 0xffeeff, intensity: 2 }]])],
                                          ]),
                                      }
                                    : undefined;
                            },
                        },
                    ],
                }),
            },
        ],
    });
    await cube.init();
    const result = cube.render(1);
    equal(result.skin?.bodyColor, 2);
    equal(result.skin?.roughness, 0.5);
    deepStrictEqual(result.body, new Float32Array(3));
    deepStrictEqual(result.sticker, squareShape.sticker());
    equal(result.appearance?.cube.length, 1);
    equal(result.appearance?.pieces.get(0)?.length, 1);
    equal(result.appearance?.emission.get(0)?.get('body')?.intensity, 2);
    cube.dispose();
});

declare module '../src/plugin.js' {
    interface EffectTargets {
        inspect: { read(value: number | undefined): void };
    }
}

test('effect plugins deliver typed samples only to a compatible renderer and clean up in order', async () => {
    const events: string[] = [];
    const changes: string[] = [];
    const values: (number | undefined)[] = [];
    const plugin = defineEffectPlugin<number>({
        id: 'pulse',
        prepare: () => ({
            sample({ timeMs, change }) {
                if (change) changes.push(change.kind === 'turn' ? change.move : change.kind);
                return timeMs === 10 ? 7 : undefined;
            },
            dispose() {
                events.push('animation');
            },
        }),
        renderers: {
            inspect: ({ read }) => ({
                update: read,
                dispose() {
                    events.push('effect');
                },
            }),
        },
    });
    const unsupported = definePlugin({
        kind: 'renderer',
        apiVersion: 1,
        id: 'unsupported',
        create() {
            throw new Error('incompatible renderer must be skipped');
        },
    });
    const renderer = definePlugin({
        kind: 'renderer',
        apiVersion: 1,
        id: 'inspect',
        effectTarget: 'inspect',
        async create(context) {
            const [effect] = context.sceneEffects!;
            const mounted = await effect.mount('inspect', { read: (value) => values.push(value) });
            return {
                render() {
                    mounted.update();
                },
                dispose() {
                    mounted.dispose();
                    events.push('renderer');
                },
            };
        },
    });
    const cube = new ArcanumCube({ plugins: [plugin], renderer: [unsupported, renderer] });
    await cube.init();
    equal(cube.rendererId, 'inspect');
    cube.render(10);
    cube.render(11);
    deepStrictEqual(values.slice(-2), [7, undefined]);
    const first = cube.beginTwist()!;
    first.preview('R', 0.1);
    await first.release();
    const second = cube.beginTwist()!;
    second.preview('R', 0.4);
    await second.release();
    await cube.undo();
    await cube.reset();
    deepStrictEqual(changes, ['R', "R'", 'reset']);
    cube.dispose();
    deepStrictEqual(events, ['effect', 'renderer', 'animation']);
});

test('renderer factories can supply a canvas or let the host allocate one per candidate', async () => {
    const supplied = {} as HTMLCanvasElement;
    const fallback = {
        remove() {
            attached.delete(fallback);
        },
    } as HTMLCanvasElement;
    const attached = new Set<HTMLCanvasElement>();
    const seen: HTMLCanvasElement[] = [];
    const container = {
        ownerDocument: { createElement: () => fallback },
        append: (canvas: HTMLCanvasElement) => attached.add(canvas),
    } as unknown as HTMLElement;
    function renderer(id: string, canvas?: HTMLCanvasElement, fail = false) {
        return definePlugin({
            kind: 'renderer',
            apiVersion: 1,
            id,
            create(context) {
                const selected = context.getCanvas(canvas);
                equal(context.getCanvas(), selected);
                seen.push(selected);
                if (fail) throw new Error('Next candidate');
                return { render() {}, dispose() {} };
            },
        });
    }
    const cube = new ArcanumCube({ container, renderer: [renderer('first', supplied, true), renderer('second')] });
    await cube.init();
    deepStrictEqual(seen, [supplied, fallback]);
    deepStrictEqual([...attached], [fallback]);
    cube.dispose();
    equal(attached.size, 0);

    const sameCanvas = new ArcanumCube({ renderer: [renderer('first', supplied, true), renderer('second', supplied)] });
    await rejects(sameCanvas.init(), /distinct canvases/);

    const explicit = new ArcanumCube({
        renderer: renderer('explicit', supplied),
        canvasFactory() {
            throw new Error('Explicit canvas should take precedence');
        },
    });
    await explicit.init();
    explicit.dispose();
});
