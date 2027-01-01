import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = process.cwd();
const temp = await mkdtemp(join(tmpdir(), 'arcanumcube-dist-'));
const env = { ...process.env, npm_config_cache: join(temp, 'cache') };
const run = (command, args, options = {}) =>
    execFileSync(command, args, {
        cwd: temp,
        env,
        encoding: 'utf8',
        ...options,
    });

try {
    await writeFile(join(temp, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
    const plugin = join(temp, 'third-party');
    const { version } = JSON.parse(await readFile('packages/arcanumcube/package.json', 'utf8'));
    await mkdir(plugin);
    await writeFile(
        join(plugin, 'package.json'),
        JSON.stringify({
            name: 'external-color-renderer',
            version: '1.0.0',
            type: 'module',
            exports: './index.js',
            peerDependencies: { '@arcanumcube/arcanumcube': '^' + version },
        }),
    );
    await writeFile(
        join(plugin, 'index.js'),
        `
        import { definePlugin } from '@arcanumcube/arcanumcube/plugin';
        export default definePlugin({
            kind: 'renderer', apiVersion: 1, id: 'example',
            create: () => ({ render: (snapshot) => snapshot.colors.join(''), dispose() {} }),
        });
    `,
    );
    const { workspaces } = JSON.parse(await readFile('package.json', 'utf8'));
    const packages = workspaces.map((path) => 'dist/' + path);
    // Check npm's actual filtering without modifying the release directory.
    const probe = join(temp, 'pack-probe');
    await cp('dist/packages/core', probe, { recursive: true });
    await writeFile(join(probe, '.env.review'), 'test');
    await writeFile(join(probe, 'not-for-release.txt'), 'test');
    const [preview] = JSON.parse(run('npm', ['pack', probe, '--dry-run', '--json', '--ignore-scripts']));
    assert.ok(!preview.files.some(({ path }) => path === '.env.review' || path === 'not-for-release.txt'));

    const packs = [...packages, 'node_modules/three', plugin].map(
        (path) => JSON.parse(run('npm', ['pack', resolve(path), '--json', '--ignore-scripts']))[0],
    );
    for (const [index, dir] of packages.entries()) {
        const pack = packs[index];
        const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
        const source = JSON.parse(await readFile(join(workspaces[index], 'package.json'), 'utf8'));
        assert.equal(pack.version, source.version, pack.name);
        const files = new Set(pack.files.map(({ path }) => path));
        assert.deepEqual(manifest.exports['.'], { types: './types/index.d.ts', import: './esm/index.js' });
        assert.equal(manifest.main, manifest.exports['.'].import);
        assert.equal(manifest.module, manifest.main);
        assert.equal(manifest.jsdelivr, './index.umd.min.js');
        assert.equal(manifest.unpkg, manifest.jsdelivr);
        assert.ok(Array.isArray(manifest.files) && !manifest.files.includes('dist'), pack.name);
        assert.ok(!Object.hasOwn(manifest.exports, './cdn'), pack.name);
        assert.equal(manifest.exports['./esm'], './esm/index.min.js');
        for (const file of ['index.umd.js', 'index.umd.min.js', 'esm/index.min.js']) {
            assert.ok(files.has(file), file);
            assert.ok(files.has(file + '.map'), file);
            const code = await readFile(join(dir, file), 'utf8');
            assert.doesNotMatch(code, /__THREE__|Multiple instances of Three/);
        }
        for (const entry of Object.values(manifest.exports)) {
            for (const path of typeof entry === 'string' ? [entry] : Object.values(entry))
                assert.ok(files.has(path.slice(2)), pack.name + ' ' + path);
        }
        for (const file of files) {
            if (file.endsWith('.map')) {
                const map = JSON.parse(await readFile(join(dir, file), 'utf8'));
                for (const value of [...map.sources, ...(map.sourcesContent ?? [])]) {
                    assert.ok(!value?.includes(root), pack.name + ' build path in ' + file);
                }
            }
            assert.doesNotMatch(
                file,
                /^(dist|demo|src)\/|\.(?:cjs|cts)(?:\.map)?$|(?:^|\/)(?:index\.html|sw\.js|manifest\.webmanifest|pwa-version\.json)$/,
                pack.name,
            );
        }
    }
    await writeFile(
        join(temp, 'smoke.mjs'),
        `
        import assert from 'node:assert/strict';
        import { readFile } from 'node:fs/promises';
        import { constants, createContext, runInContext } from 'node:vm';
        import { ArcanumCube } from '@arcanumcube/arcanumcube';
        import { ArcanumCubeCore } from '@arcanumcube/core';
        import plugin from 'external-color-renderer';
        const core = '@arcanumcube/core';
        const display = '@arcanumcube/arcanumcube';
        assert.equal((await import(display)).defaultTheme().id, 'default');
        {
            const { solve } = await import('@arcanumcube/plugin-solver-kociemba/node');
            const cube = new ArcanumCubeCore();
            cube.twist(['M', 'E2', 'R']);
            cube.twist(await solve(cube.getStickerColors()));
            assert.ok(cube.isSolved());
        }
        assert.equal(typeof (await import('@arcanumcube/plugin-solver-kociemba')).solve, 'function');
        {
            const entry = await import('@arcanumcube/plugin-solver-kociemba');
            const { moduleUrl } = entry.kociembaSolver();
            const runtime = await import(moduleUrl);
            const state = new ArcanumCubeCore();
            state.twist('R');
            state.twist(await runtime.solve(state.snapshot(), undefined, () => {}, 'cpu'));
            assert.ok(state.isSolved());
        }
        const twistcost = '@arcanumcube/plugin-solver-twistcost';
        {
            const entry = await import(twistcost);
            const solver = entry.twistCostSolver();
            assert.equal(solver.kind, 'solver');
            assert.equal(solver.id, 'twistcost');
            assert.equal(typeof (await import(solver.moduleUrl)).solve, 'function');
            assert.equal((await readFile(new URL(solver.configuration.weightsUrl))).byteLength, 4740352);
        }
        {
            const scanner = await import('@arcanumcube/plugin-scanner-simple');
            assert.equal(typeof scanner.createCubeScanner, 'function');
            assert.equal(typeof (await import('@arcanumcube/plugin-scanner-simple/view')).drawScanOverlay, 'function');
            const colors = new ArcanumCubeCore().getStickerColors();
            assert.deepEqual(scanner.toStickerColors(colors), colors);
        }
        {
            const { threeRenderer, createThreeView } = await import(display + '/three');
            const { webgpuRenderer } = await import(display + '/webgpu');
            const { threeWebgpuRenderer } = await import(display + '/three-webgpu');
assert.equal(threeWebgpuRenderer().id,'three-webgpu');
            assert.equal(threeRenderer().id, 'three');
            assert.equal(webgpuRenderer().id, 'webgpu');
            assert.equal(typeof createThreeView, 'function');
        }
        {
            const { threeRenderer, ArcanumCubeObject } = await import(display + '/three');
            const cube = new ArcanumCube({renderer:threeRenderer({mode:'external'})});
            await cube.init();
            assert.ok(cube.view.object instanceof ArcanumCubeObject);
            await cube.twist('R');
            assert.equal(cube.getHistory()[0], 'R');
            cube.dispose();
        }
        const umdUrl = (pkg, minified) =>
            new URL(minified ? '../index.umd.min.js' : '../index.umd.js', import.meta.resolve(pkg));
        for (const url of [import.meta.resolve(display), umdUrl(display, true), import.meta.resolve(display + '/cdn/esm')]) {
            assert.doesNotMatch(await readFile(new URL(url), 'utf8'), /lightning/i);
        }
        const realPackage = '@arcanumcube/theme-real';
        const clayPackage = '@arcanumcube/theme-clay';
        const entries = [
            ['plugin-piece-float', 'floatPieces', 'float'],
            ['plugin-effect-lightning', 'lightningEffect', 'lightning'],
            ['plugin-skin-pastel', 'pastelSkin', 'pastel'],
            ['plugin-skin-gold', 'goldSkin', 'gold'],
            ['plugin-effect-glow', 'glowEffect', 'glow'],
            ['plugin-reset-explosion', 'resetExplosion', 'reset-explosion'],
            ['theme-real', 'realTheme', 'real'],
            ['theme-crystal', 'crystalTheme', 'crystal'],
            ['theme-gelatinous-cube', 'gelatinousCubeTheme', 'gelatinous-cube'],
            ['theme-earth', 'earthTheme', 'earth'],
            ['theme-artifact', 'artifactTheme', 'artifact'],
            ['theme-clay', 'clayTheme', 'clay'],
            ['theme-fabric', 'fabricTheme', 'fabric'],
            ['plugin-solver-kociemba', 'kociembaSolver', 'kociemba'],
            ['plugin-solver-twistcost', 'twistCostSolver', 'twistcost'],
            ['plugin-scanner-simple', 'simpleScanner', 'simple'],
        ];
        assert.equal(typeof (await import('@arcanumcube/plugin-effect-glow')).createGlowPipeline, 'function');
        const { resetExplosion } = await import('@arcanumcube/plugin-reset-explosion');
        assert.equal(resetExplosion().durationMs, 2000);
        assert.equal(resetExplosion({ durationMs: 1800 }).durationMs, 1800);
        for (const [pkg, name, id] of entries) {
            const module = '@arcanumcube/' + pkg;
            assert.equal((await import(module))[name]().id, id);
            assert.equal((await import(module + '/esm'))[name]().id, id);
        }
        assert.equal(typeof (await import('@arcanumcube/control/esm')).CubeControls, 'function');
        let api;
        for (const minified of [false, true]) {
            const document = {};
            const sandbox = createContext({ AbortController, performance, console, atob, URL, document });
            const globals = Object.keys(sandbox);
            const load = async (pkg) => {
                const base = 'https://cdn.example/npm/@arcanumcube/' + pkg + '@${version}';
                document.currentScript = { src: base + (minified ? '' : '/index.umd.js') };
                const url = umdUrl('@arcanumcube/' + pkg, minified);
                runInContext(await readFile(url, 'utf8'), sandbox, {
                    filename: import.meta.filename, importModuleDynamically: constants.USE_MAIN_CONTEXT_DEFAULT_LOADER,
                });
            };
            await load('core');
            api = sandbox.ARCANUMCUBE;
            assert.equal(new api.ArcanumCubeCore().isSolved(), true);
            const faces = api.FACES;
            await load('arcanumcube');
            await load('control');
            for (const [pkg, name, id] of entries) {
                await load(pkg);
                assert.equal(api[name]().id, id);
            }
            assert.deepEqual(Object.keys(sandbox), [...globals, 'ARCANUMCUBE']);
            assert.equal(sandbox.ARCANUMCUBE, api);
            assert.equal(api.FACES, faces);
            assert.equal(typeof api.CubeControls, 'function');
            const solver = api.twistCostSolver();
            for (const path of [solver.moduleUrl, solver.configuration.weightsUrl])
                assert.ok(path.startsWith('https://cdn.example/npm/@arcanumcube/plugin-solver-twistcost@${version}/assets/'));
            const testCube = new api.ArcanumCube({ renderer: plugin });
            await testCube.init();
            assert.equal(testCube.render(), new api.ArcanumCubeCore().getStickerColors().join(''));
            const controls = new api.CubeControls({ cubes: [], canvas: {}, camera: {}, autoConnect: false });
            assert.equal(controls.active, false);
            controls.dispose();
            testCube.dispose();
            await api.ready();
        }
        for (const { realTheme } of [
            await import(realPackage), await import(realPackage + '/cdn/esm'), api,
        ]) {
            const { skin: realSkin, models } = realTheme().prepare();
            const realBuilder = models[0].prepare({ skin: realSkin, signal: new AbortController().signal });
            assert.equal(realBuilder.build(new ArcanumCubeCore().snapshot()).length, 81);
            realBuilder.dispose();
        }
        {
            const {threeRenderer} = await import(display + '/three');
            const { clayTheme } = await import(clayPackage);
            const cube = new ArcanumCube({renderer:threeRenderer({mode:'external'}), theme: clayTheme({ geometry: { sticker: { cornerRadius: 0.08 } } }) });
            await cube.init();
            const { CubeControls } = await import('@arcanumcube/control/three');
            const { PerspectiveCamera, Box3 } = await import('three');
            assert.ok(!cube.view.getBounds(new Box3()).isEmpty());
            const controls = new CubeControls({ cubes: [cube], camera: new PerspectiveCamera(), canvas: {}, autoConnect: false });
            assert.equal(controls.active, false);
            controls.dispose();
            cube.dispose();
        }
        const { floatPieces } = await import('@arcanumcube/plugin-piece-float');
        const { pastelSkin } = await import('@arcanumcube/plugin-skin-pastel');
        const renderer = {
            kind: 'renderer', id: 'combined', apiVersion: 1, capabilities: ['skin', 'animation'],
            create: (context) => ({
                render: (snapshot, frame) => [context.skin.bodyColor, frame.effects.get(0).length, snapshot.colors.length],
                dispose() {},
            }),
        };
        const combined = new ArcanumCube({
            plugins: [floatPieces(), pastelSkin()], renderer: [renderer],
        });
        await combined.init();
        assert.deepEqual(combined.render(10), [0x20242b, 1, 54]);
        assert.deepEqual(combined.getHistory(), []);
        combined.dispose();
        const cube = new ArcanumCube({ renderer: [plugin] });
        await cube.init();
        assert.equal(cube.render(), new ArcanumCubeCore().getStickerColors().join(''));
        await cube.twist('U');
        assert.equal(cube.isSolved(), false);
        cube.dispose();

        assert.equal(new (await import(core + '/cdn/esm')).ArcanumCubeCore().isSolved(), true);
    `,
    );
    for (const [name, source] of [
        ['core.mts', "import { ArcanumCubeCore } from '@arcanumcube/core'; new ArcanumCubeCore().twist('R');"],
        [
            'display.mts',
            "import { ArcanumCube } from '@arcanumcube/arcanumcube'; import { threeRenderer } from '@arcanumcube/arcanumcube/three'; new ArcanumCube({ renderer: threeRenderer({ canvas: document.createElement('canvas') }) });",
        ],
        [
            'shared-device.mts',
            "import { ArcanumCube } from '@arcanumcube/arcanumcube'; import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu'; declare const device: GPUDevice; new ArcanumCube({ container: document.body, renderer: webgpuRenderer({ device }), frameClock: 'external' });",
        ],
        [
            'plugins.mts',
            "import { ArcanumCube } from '@arcanumcube/arcanumcube'; import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu'; import { floatPieces } from '@arcanumcube/plugin-piece-float'; import { pastelSkin } from '@arcanumcube/plugin-skin-pastel'; new ArcanumCube({ plugins: [floatPieces({ amplitude: 0.05 }), pastelSkin()], renderer: webgpuRenderer({ canvas: document.createElement('canvas') }) });",
        ],
        [
            'presets.mts',
            "import { ArcanumCube } from '@arcanumcube/arcanumcube'; import { realTheme } from '@arcanumcube/theme-real'; import { threeRenderer } from '@arcanumcube/arcanumcube/three'; import { lightningEffect } from '@arcanumcube/plugin-effect-lightning'; new ArcanumCube({ renderer:threeRenderer(), container: document.body, theme: realTheme(), plugins: [lightningEffect({ geometry: { coreWidth: 0.025 } })] });",
        ],
    ])
        await writeFile(join(temp, name), source);

    const install = (artifacts) =>
        run('npm', [
            'install',
            '--offline',
            '--no-audit',
            '--no-fund',
            '--ignore-scripts',
            ...artifacts.map(({ filename }) => './' + filename),
        ]);
    install(
        packs.filter(({ name }) =>
            [
                '@arcanumcube/core',
                '@arcanumcube/arcanumcube',
                '@arcanumcube/theme-real',
                '@arcanumcube/theme-clay',
                '@arcanumcube/theme-fabric',
                '@arcanumcube/theme-earth',
                '@arcanumcube/theme-artifact',
                '@arcanumcube/theme-crystal',
                '@arcanumcube/theme-gelatinous-cube',
                '@arcanumcube/plugin-effect-glow',
                '@arcanumcube/plugin-effect-lightning',
                '@arcanumcube/control',
                '@arcanumcube/plugin-reset-explosion',
            ].includes(name),
        ),
    );
    run(
        process.execPath,
        [
            '--input-type=module',
            '-e',
            `
        import assert from 'node:assert/strict';
        import { ArcanumCube } from '@arcanumcube/arcanumcube';
        assert.throws(() => import.meta.resolve('@moonglow/celestia-controls/core'), {code:'ERR_MODULE_NOT_FOUND'});
        const {webgpuRenderer}=await import('@arcanumcube/arcanumcube/webgpu');
        const {realTheme}=await import('@arcanumcube/theme-real');
        const {resetExplosion}=await import('@arcanumcube/plugin-reset-explosion');
        assert.equal(typeof (await import('@arcanumcube/control/webgpu')).CubeControls,'function');
        const native=new ArcanumCube({renderer:webgpuRenderer(),theme:realTheme(),plugins:[resetExplosion()]});
        native.dispose();
        assert.throws(() => import.meta.resolve('three'), {code: 'ERR_MODULE_NOT_FOUND'});
        const geometry = '@arcanumcube/arcanumcube/geometry';
        {
            const api = await import(geometry);
            const mesh = api.createPlaneMesh({width:1, height:1});
            assert.equal(api.createMeshBuffers(mesh).indexCount, 6);
        }
        const renderer = {kind: 'renderer', apiVersion: 1, id: 'plain', create: () => ({
            render: (snapshot) => snapshot.colors.length, dispose() {},
        })};
        const cube = new ArcanumCube({renderer: [renderer]});
        await cube.init();
        assert.equal(cube.render(), 54);
        cube.dispose();
    `,
        ],
        { stdio: 'inherit' },
    );
    {
        const source =
            'import { createSquareMesh, createMeshBuffers, type MeshData } from "@arcanumcube/arcanumcube/geometry"; const mesh: MeshData = createSquareMesh({size:1}); createMeshBuffers(mesh);';
        const file = 'geometry.mts';
        await writeFile(join(temp, file), source);
        run(
            process.execPath,
            [
                resolve(root, 'node_modules/typescript/bin/tsc'),
                '--noEmit',
                '--strict',
                '--module',
                'NodeNext',
                '--lib',
                'ES2022',
                file,
            ],
            { stdio: 'inherit' },
        );
    }
    const tsc = resolve(root, 'node_modules/typescript/bin/tsc');
    await writeFile(
        join(temp, 'native.mts'),
        `
        import {ArcanumCube} from '@arcanumcube/arcanumcube';
        import {webgpuRenderer} from '@arcanumcube/arcanumcube/webgpu';
        import {realTheme} from '@arcanumcube/theme-real';
        import {CubeControls} from '@arcanumcube/control/webgpu';
        import {clayTheme} from '@arcanumcube/theme-clay/webgpu';
        import {fabricTheme} from '@arcanumcube/theme-fabric/webgpu';
        import {earthTheme} from '@arcanumcube/theme-earth/webgpu';
        import {resetExplosion} from '@arcanumcube/plugin-reset-explosion';
        import {artifactTheme} from '@arcanumcube/theme-artifact/webgpu';
        import {crystalTheme} from '@arcanumcube/theme-crystal/webgpu';
        import {gelatinousCubeTheme} from '@arcanumcube/theme-gelatinous-cube/webgpu';
        import {glowEffect} from '@arcanumcube/plugin-effect-glow/webgpu';
        import {lightningEffect} from '@arcanumcube/plugin-effect-lightning/webgpu';
        export const registry=[realTheme,clayTheme,fabricTheme,earthTheme,resetExplosion,artifactTheme,crystalTheme,gelatinousCubeTheme];
        export const plugins=[glowEffect(),lightningEffect()];
        declare const device: GPUDevice, pass:GPURenderPassEncoder, camera:import('@arcanumcube/arcanumcube/webgpu').WebGPUCamera;
        const native=new ArcanumCube({renderer:webgpuRenderer({mode:'external',device,colorFormat:'bgra8unorm'}),theme:crystalTheme(),plugins});
        await native.init();
        native.update(0);
        native.view.prepare({camera});
        native.view.draw(pass);
        native.view.getPieceMatrix(1,new Float32Array(16));
        new CubeControls({camera,cubes:[native],canvas:document.createElement('canvas')});
    `,
    );
    run(
        process.execPath,
        [tsc, '--noEmit', '--strict', '--module', 'NodeNext', '--lib', 'ES2022,DOM', 'native.mts', 'shared-device.mts'],
        { stdio: 'inherit' },
    );
    const nativeBundle = await build({
        absWorkingDir: temp,
        entryPoints: ['native.mts'],
        bundle: true,
        platform: 'browser',
        format: 'esm',
        metafile: true,
        write: false,
    });
    assert.ok(!Object.keys(nativeBundle.metafile.inputs).some((path) => path.includes('node_modules/three/')));
    install(packs);
    run(process.execPath, ['smoke.mjs'], { stdio: 'inherit' });
    for (const [lib, files] of [
        ['ES2022', ['core.mts']],
        ['ES2022,DOM', ['shared-device.mts', 'plugins.mts']],
    ]) {
        run(process.execPath, [tsc, '--noEmit', '--strict', '--module', 'NodeNext', '--lib', lib, ...files], {
            stdio: 'inherit',
        });
    }
    // Only consumers of the Three.js APIs need Three.js declarations.
    const types = join(temp, 'node_modules/@types');
    await mkdir(types, { recursive: true });
    await symlink(resolve(root, 'node_modules/@types/three'), join(types, 'three'), 'dir');
    await writeFile(
        join(temp, 'controls.mts'),
        `
        import { ArcanumCube } from '@arcanumcube/arcanumcube';
        import { threeRenderer } from '@arcanumcube/arcanumcube/three';
        import { CubeControls } from '@arcanumcube/control/three';
        import { glowEffect } from '@arcanumcube/plugin-effect-glow';
        import { PerspectiveCamera, Raycaster } from 'three';
        const canvas = document.createElement('canvas');
        const cube = new ArcanumCube({ renderer:threeRenderer(), container:document.body, plugins: [glowEffect()], twist:{ commitAngle:0.4 } });
        await cube.init();
        new CubeControls(cube).dispose();
        cube.view.pick(new Raycaster());
        const sceneCube = new ArcanumCube({renderer:threeRenderer({mode:'external'})});
        new CubeControls({ canvas, camera:new PerspectiveCamera(), cubes:[sceneCube] }).dispose();
    `,
    );
    run(
        process.execPath,
        [
            tsc,
            '--noEmit',
            '--strict',
            '--module',
            'NodeNext',
            '--lib',
            'ES2022,DOM,DOM.Iterable',
            'controls.mts',
            'display.mts',
            'presets.mts',
        ],
        { stdio: 'inherit' },
    );
    console.log('Packed npm, ESM types, CDN ESM, UMD, and external plugin smoke tests passed.');
} finally {
    await rm(temp, { recursive: true, force: true });
}
