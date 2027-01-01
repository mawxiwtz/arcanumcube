import { clayTheme } from '@arcanumcube/theme-clay/webgpu';
import { artifactTheme } from '@arcanumcube/theme-artifact/webgpu';
import { crystalTheme as nativeCrystal } from '@arcanumcube/theme-crystal/webgpu';
import { gelatinousCubeTheme } from '@arcanumcube/theme-gelatinous-cube/webgpu';
import { glowEffect } from '@arcanumcube/plugin-effect-glow/webgpu';
import { lightningEffect } from '@arcanumcube/plugin-effect-lightning/webgpu';
import { deepEqual, equal, ok, rejects } from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { ArcanumCube } from '../src/index.js';
import { webgpuRenderer } from '../src/webgpu.js';
import { threeRenderer } from '../src/three.js';
import { threeWebgpuRenderer } from '../src/three-webgpu.js';
import { compose } from '../src/pose.js';
import { realTheme } from '@arcanumcube/theme-real';
import { resetExplosion } from '@arcanumcube/plugin-reset-explosion';
import { floatPieces } from '@arcanumcube/plugin-piece-float';
import { crystalTheme } from '@arcanumcube/theme-crystal';
import { CelestiaPerspectiveCamera } from '@moonglow/celestia-controls/webgpu';
import { CubeControls } from '@arcanumcube/control/webgpu';

function recordingDevice() {
    const live = new Set<object>();
    const allocate = () => {
        const item = {
            destroy() {
                ok(live.delete(item));
            },
            createView: () => ({}),
        };
        live.add(item);
        return item;
    };
    let configuration: GPURenderPipelineDescriptor | undefined;
    const calls: number[] = [];
    const draws: number[][] = [];
    let nodes: Float32Array | undefined;
    const device = {
        lost: new Promise(() => {}),
        createBuffer: allocate,
        createTexture: allocate,
        createSampler: () => ({}),
        createBindGroup: () => ({}),
        createShaderModule: ({ code }: GPUShaderModuleDescriptor) => ({ code }),
        createRenderPipeline: () => ({ getBindGroupLayout: () => ({}) }),
        async createRenderPipelineAsync(config: GPURenderPipelineDescriptor) {
            configuration = config;
            return { getBindGroupLayout: () => ({}) };
        },
        queue: {
            writeTexture() {},
            writeBuffer(_: GPUBuffer, _offset: number, data: Float32Array) {
                if (data.length === 27 * 27 * 4) nodes = data.slice();
            },
        },
    } as unknown as GPUDevice;
    const pass = {
        setPipeline() {},
        setBindGroup() {},
        setIndexBuffer() {},
        setVertexBuffer() {},
        draw(size: number, count = 1) {
            draws.push([size, count]);
        },
        drawIndexed(_: number, count: number) {
            calls.push(count);
        },
    } as unknown as GPURenderPassEncoder;
    return {
        device,
        live,
        calls,
        draws,
        get nodes() {
            return nodes;
        },
        pass,
        get configuration() {
            return configuration;
        },
    };
}
function installUsageFlags(t: TestContext) {
    const previous = Object.getOwnPropertyDescriptors(globalThis);
    for (const [name, value] of Object.entries({
        GPUBufferUsage: { COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128 },
        GPUTextureUsage: { COPY_DST: 2, TEXTURE_BINDING: 4, RENDER_ATTACHMENT: 16 },
    })) {
        if (previous[name]) continue;
        Object.defineProperty(globalThis, name, { value, configurable: true });
        t.after(() => {
            Reflect.deleteProperty(globalThis, name);
        });
    }
}
test('external WebGPU borrows the pass, prepares 81 instances and supports Celestia ray picking', async (t) => {
    const gpu = recordingDevice();
    installUsageFlags(t);
    const renderer = webgpuRenderer({
        mode: 'external',
        device: gpu.device,
        colorFormat: 'rgba8unorm',
        depthFormat: 'depth24plus',
        sampleCount: 4,
        reversedZ: true,
    });
    const cube = new ArcanumCube({ theme: realTheme(), renderer });
    await cube.init();
    try {
        const camera = new CelestiaPerspectiveCamera(35, 1, 0.1, 100);
        cube.update(0);
        const hit = cube.view.pick(camera.getRay(0, 0));
        equal(hit?.face, 'F');
        equal(hit?.color, 1);
        ok(hit?.intersection);
        const canvas = {
            getBoundingClientRect: () => ({ width: 400, height: 400, left: 0, top: 0 }),
        } as HTMLCanvasElement;
        const input = new CubeControls({ canvas, camera, cubes: [cube], autoConnect: false });
        ok(
            input.pointerDown({
                button: 0,
                clientX: 200,
                clientY: 200,
                pointerId: 1,
                pointerType: 'mouse',
            } as PointerEvent),
        );
        input.cancel();
        input.dispose();
        cube.view.prepare({ camera, worldMatrix: compose([10, 0, 0]) });
        equal(cube.view.pick(camera.getRay(0, 0)), undefined);
        equal(gpu.configuration?.depthStencil?.depthCompare, 'greater');
        equal(gpu.configuration?.multisample?.count, 4);
        deepEqual(gpu.calls, []);
        cube.view.draw(gpu.pass);
        deepEqual(
            gpu.calls.sort((a, b) => a - b),
            [1, 6, 8, 12, 54],
        );
    } finally {
        cube.dispose();
    }
    equal(gpu.live.size, 0);
});
for (const theme of [undefined, realTheme()])
    test(
        'external factories agree on animated piece matrices with ' + (theme ? 'real' : 'default') + ' theme',
        async (t) => {
            const gpu = recordingDevice();
            installUsageFlags(t);
            const options = { theme, plugins: [floatPieces(), resetExplosion({ distance: [2, 2], durationMs: 1000 })] };
            const cubes = [
                new ArcanumCube({ ...options, renderer: threeRenderer({ mode: 'external' }) }),
                new ArcanumCube({
                    ...options,
                    renderer: threeWebgpuRenderer({
                        mode: 'external',
                        renderer: { compute() {} } as unknown as import('three/webgpu').WebGPURenderer,
                    }),
                }),
                new ArcanumCube({
                    ...options,
                    renderer: webgpuRenderer({ mode: 'external', device: gpu.device, colorFormat: 'bgra8unorm' }),
                }),
            ];
            function check(time: number) {
                const matrices = cubes.map((c) => {
                    c.update(time);
                    return c.view.pieceMatrices;
                });
                for (const m of matrices.slice(1))
                    for (let i = 0; i < 27 * 16; i++)
                        ok(Math.abs(m[i] - matrices[0][i]) < 1e-5, 'matrix mismatch at ' + i + ' at ' + time);
            }
            try {
                await Promise.all(cubes.map((c) => c.init()));
                check(0);
                for (const [i, move] of (['R', 'U', 'M', "F'", 'S2'] as const).entries()) {
                    const done = cubes.map((c) => c.twist(move, { durationMs: 100 }));
                    check(i * 100 + 50);
                    check(i * 100 + 100);
                    await Promise.all(done);
                }
                const done = cubes.map((c) => c.reset());
                for (const time of [670, 985, 1380, 1500]) check(time);
                await Promise.all(done);
                check(1600);
            } finally {
                cubes.forEach((c) => c.dispose());
            }
            equal(gpu.live.size, 0);
        },
    );
test('incompatible themes fail before GPU allocation and explicit fallback retains external clock', async () => {
    const gpu = recordingDevice();
    const native = webgpuRenderer({ mode: 'external', device: gpu.device, colorFormat: 'bgra8unorm' });
    const unsupported = new ArcanumCube({ theme: crystalTheme(), renderer: native });
    await rejects(unsupported.init(), /model format three/);
    unsupported.dispose();
    const cube = new ArcanumCube({ theme: crystalTheme(), renderer: [native, threeRenderer({ mode: 'external' })] });
    try {
        await cube.init();
        equal(cube.rendererId, 'three');
        cube.update(0);
        const done = cube.twist('R', { durationMs: 100 });
        cube.update(50);
        equal(cube.historyLength, 0);
        cube.update(100);
        await done;
        equal(cube.historyLength, 1);
    } finally {
        cube.dispose();
    }
    equal(gpu.live.size, 0);
});

for (const depthFormat of ['depth24plus', undefined] as const)
    test(
        'native Crystal combines refraction, Glow and Lightning with ' + (depthFormat ?? 'no depth buffer'),
        async (t) => {
            installUsageFlags(t);
            const gpu = recordingDevice(),
                camera = new CelestiaPerspectiveCamera(35, 1, 0.1, 100);
            const cube = new ArcanumCube({
                theme: nativeCrystal({ density: 2.5, clarity: 1 }),
                plugins: [glowEffect(), lightningEffect({ ambient: { count: [0, 0] } })],
                renderer: webgpuRenderer({
                    mode: 'external',
                    device: gpu.device,
                    colorFormat: 'rgba8unorm',
                    depthFormat,
                    reversedZ: true,
                }),
            });
            try {
                await cube.init();
                const module = gpu.configuration!.fragment!.module as unknown as GPUShaderModuleDescriptor;
                equal(module.code.includes('@builtin(frag_depth)'), !!depthFormat);
                cube.update(0);
                const draw = () => {
                    cube.view.prepare({
                        camera,
                        background: { color: {} as GPUTextureView, depth: {} as GPUTextureView },
                    });
                    cube.view.draw(gpu.pass);
                };
                equal(cube.view.pick(camera.getRay(0, 0))?.face, 'F');
                draw();
                deepEqual(gpu.draws, [
                    [36, 1],
                    [6, 54],
                ]);
                await cube.twist('R');
                cube.update(30);
                draw();
                ok(gpu.draws.at(-1)![1] > 54);
                cube.update(1000);
                draw();
                deepEqual(gpu.draws.at(-1), [6, 54]);
            } finally {
                cube.dispose();
            }
            equal(gpu.live.size, 0);
        },
    );
test('native Gelatinous Cube uploads a soft lattice, deforms under pressure and settles on release', async (t) => {
    installUsageFlags(t);
    const gpu = recordingDevice();
    const cube = new ArcanumCube({
        theme: gelatinousCubeTheme(),
        renderer: webgpuRenderer({ mode: 'external', device: gpu.device, colorFormat: 'rgba8unorm' }),
    });
    try {
        await cube.init();
        cube.update(0);
        const hit = cube.view.pick({ origin: [0, 0, 8], direction: [0, 0, -1] })!;
        const rest = gpu.nodes!;
        ok(rest);
        cube.contacts.set(0, {
            pieceId: hit.pieceId,
            position: hit.piecePoint,
            normal: hit.pieceNormal,
            pointerType: 'mouse',
            pressure: 1,
        });
        for (let time = 16; time <= 128; time += 16) cube.update(time);
        const front = (hit.pieceId * 27 + 22) * 4 + 2;
        ok(gpu.nodes![front] < rest[front] - 0.001);
        cube.contacts.clear();
        cube.update(1500);
        deepEqual(gpu.nodes, rest);
    } finally {
        cube.dispose();
    }
    equal(gpu.live.size, 0);
});
test('native Artifact builds engraved metal, six masked runes and a hidden axis without Three textures', async (t) => {
    installUsageFlags(t);
    const gpu = recordingDevice();
    const cube = new ArcanumCube({
        theme: artifactTheme({ bodyMapUrl: '', bodyRoughnessMapUrl: '', bodyBumpMapUrl: '' }),
        renderer: webgpuRenderer({ mode: 'external', device: gpu.device, colorFormat: 'rgba8unorm' }),
    });
    try {
        await cube.init();
        const camera = new CelestiaPerspectiveCamera(35, 1, 0.1, 100);
        equal(cube.view.pick(camera.getRay(0, 0))?.color, 1);
        cube.view.prepare({ camera });
        cube.view.draw(gpu.pass);
        equal(
            gpu.calls.reduce((a, b) => a + b, 0),
            27 + 54 * 3,
        );
    } finally {
        cube.dispose();
    }
    equal(gpu.live.size, 0);
});

test('native Clay presses as deep as Three and restores its mesh on release', async (t) => {
    installUsageFlags(t);
    const gpu = recordingDevice();
    const renderer = webgpuRenderer({ mode: 'external', device: gpu.device, colorFormat: 'rgba8unorm' });
    const cube = new ArcanumCube({ theme: clayTheme(), renderer, frameClock: 'external' });
    await cube.init();
    t.after(() => cube.dispose());
    cube.update(0);
    const hit = cube.view.pick({ origin: [0, 0, 6], direction: [0, 0, -1] });
    ok(hit?.intersection && hit.intersection !== true);
    const sticker = hit.intersection;
    equal(sticker.color, 1);
    const positions = sticker.mesh.positions,
        rest = positions.slice();
    cube.contacts.set(1, {
        pieceId: hit.pieceId,
        position: hit.piecePoint,
        normal: hit.pieceNormal,
        pressure: 1,
        pointerType: 'mouse',
    });
    cube.update(0);
    cube.update(120);
    let depth = 0;
    for (let i = 2; i < positions.length; i += 3) depth = Math.max(depth, rest[i] - positions[i]);
    ok(depth > 0.27 && depth < 0.3, String(depth));
    ok(sticker.revision && sticker.mesh.normals.every(Number.isFinite));
    cube.contacts.delete(1);
    cube.update(140);
    cube.update(1640);
    deepEqual(positions, rest);
});
