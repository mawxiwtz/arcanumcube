import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import process from 'node:process';
import { build } from 'esbuild';

const entryPoints = (await readdir('packages', { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith('.test.ts') && basename(entry.parentPath) === 'test')
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();

if (entryPoints.length === 0) {
    throw new Error('No TypeScript test files found in workspace test directories');
}

const outdir = await mkdtemp(join(tmpdir(), 'arcanumcube-test-'));
try {
    const { metafile } = await build({
        entryPoints,
        outbase: 'packages',
        outdir,
        outExtension: { '.js': '.mjs' },
        bundle: true,
        loader: { '.jpg': 'dataurl' },
        platform: 'node',
        format: 'esm',
        sourcemap: 'inline',
        plugins: [
            {
                name: 'worker-url',
                setup(builder) {
                    builder.onResolve({ filter: /\?worker&url$/ }, () => ({
                        path: 'solver-worker.js',
                        namespace: 'worker-url',
                    }));
                    builder.onLoad({ filter: /.*/, namespace: 'worker-url' }, ({ path }) => ({
                        contents: `export default ${JSON.stringify(path)};`,
                    }));
                },
            },
        ],
        metafile: true,
    });

    const result = spawnSync(
        process.execPath,
        ['--enable-source-maps', '--test', ...process.argv.slice(2), ...Object.keys(metafile.outputs)],
        { stdio: 'inherit' },
    );
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
} finally {
    await rm(outdir, { recursive: true, force: true });
}
