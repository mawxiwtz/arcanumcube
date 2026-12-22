import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { build } from 'esbuild';

const entryPoints = (await readdir('test', { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith('.test.ts'))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();

if (entryPoints.length === 0) {
    throw new Error('No TypeScript test files found in test/');
}

const outdir = await mkdtemp(join(tmpdir(), 'arcanumcube-test-'));
try {
    const { metafile } = await build({
        entryPoints,
        outbase: 'test',
        outdir,
        outExtension: { '.js': '.mjs' },
        bundle: true,
        platform: 'node',
        format: 'esm',
        sourcemap: 'inline',
        metafile: true,
    });

    const result = spawnSync(
        process.execPath,
        [
            '--enable-source-maps',
            '--test',
            ...process.argv.slice(2),
            ...Object.keys(metafile.outputs),
        ],
        { stdio: 'inherit' },
    );
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
} finally {
    await rm(outdir, { recursive: true, force: true });
}
