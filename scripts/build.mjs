import { execFileSync } from 'node:child_process';
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { build as esbuild } from 'esbuild';
import { build } from 'vite';
import { buildCdn, isThree } from './build-cdn.mjs';

const { workspaces } = JSON.parse(await readFile('package.json', 'utf8'));
const core = '@arcanumcube/core';
const tsc = resolve('node_modules/typescript/bin/tsc');
const worker = {
    format: 'es',
    plugins: () => [
        {
            name: 'resolve-core-solver',
            resolveId(id) {
                if (id === core) return resolve('packages/core/src/index.ts');
            },
            options(options) {
                if (String(options.input).endsWith('/src/runtime.ts')) {
                    return { ...options, preserveEntrySignatures: 'strict' };
                }
            },
        },
    ],
};

async function buildPackage(path) {
    const manifest = JSON.parse(await readFile(resolve(path, 'package.json'), 'utf8'));
    const outDir = resolve(path, 'dist');
    const entries = Object.values(manifest.exports)
        .filter((entry) => entry.import)
        .map((entry) => basename(entry.import, '.js'));
    await build({
        configFile: false,
        base: './',
        worker,
        build: {
            outDir,
            emptyOutDir: true,
            minify: false,
            sourcemap: true,
            lib: {
                entry: Object.fromEntries(entries.map((key) => [key, resolve(path, 'src', key + '.ts')])),
                formats: ['es'],
                fileName: (_, name) => 'esm/' + name + '.js',
            },
            rolldownOptions: {
                external: (id) => isThree(id) || id.startsWith('@arcanumcube/') || id.startsWith('node:'),
                output: { chunkFileNames: 'esm/[name]-[hash].js', assetFileNames: 'assets/[name]-[hash][extname]' },
            },
        },
    });
    if (entries.includes('node')) {
        await esbuild({
            entryPoints: [resolve(path, 'src/solver-node-worker.ts')],
            outfile: resolve(outDir, 'esm/solver-node-worker.mjs'),
            bundle: true,
            platform: 'node',
            format: 'esm',
        });
    }
    execFileSync(process.execPath, [tsc, '-p', resolve(path, 'tsconfig.build.json')], { stdio: 'inherit' });
    await buildCdn(outDir, manifest.name);

    // Stage only the allowlisted files. Workspace imports still resolve against the local dist.
    const publish = resolve('dist/packages', basename(path));
    await rm(publish, { recursive: true, force: true });
    for (const item of manifest.files) {
        await cp(resolve(path, item), item === 'dist' ? publish : resolve(publish, item), { recursive: true });
    }
    // dist/ is flattened at publication. Keep an explicit npm allowlist at the new root.
    manifest.files = manifest.files.flatMap((item) =>
        item === 'dist'
            ? [
                  'esm/',
                  'types/',
                  'assets/',
                  'index.umd.js',
                  'index.umd.js.map',
                  'index.umd.min.js',
                  'index.umd.min.js.map',
              ]
            : item,
    );
    const json = JSON.stringify(
        manifest,
        (_, value) => (typeof value === 'string' ? value.replace(/^\.\/dist\//, './') : value),
        2,
    );
    await writeFile(resolve(publish, 'package.json'), json + '\n');
}

const target = process.argv[2] ?? 'all';
if (!['packages', 'demo', 'all'].includes(target)) throw new Error('Unknown build target ' + target);
if (target !== 'demo') {
    // Build declarations and shared modules in dependency order.
    const order = ['packages/core', 'packages/arcanumcube', ...workspaces];
    for (const path of new Set(order)) await buildPackage(path);
}
if (target !== 'packages') {
    await build({ mode: 'core' });
    await build({ mode: 'production' });
}
