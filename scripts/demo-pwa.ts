import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

export function demoPwa(root: string): Plugin {
    return {
        name: 'arcanumcube-demo-pwa',
        apply: 'build',
        generateBundle: {
            order: 'post',
            handler(_, bundle) {
                const publicFiles = [
                    'manifest.webmanifest',
                    'icons/cube-180.png',
                    'icons/cube-192.png',
                    'icons/cube-512.png',
                    'icons/cube-maskable-512.png',
                ];
                const files = Object.keys(bundle).sort();
                const onDemand = files.filter((file) => {
                    const output = bundle[file];
                    return (
                        /\/weights-/.test(file) ||
                        (output.type === 'chunk' && output.facadeModuleId?.endsWith('/src/default-model.ts'))
                    );
                });
                const precache = [...files.filter((file) => !onDemand.includes(file)), ...publicFiles];
                const worker = readFileSync(resolve(root, 'service-worker.js'), 'utf8');
                const revision = createHash('sha256').update(worker);
                for (const file of files) {
                    const output = bundle[file];
                    revision.update(file).update(output.type === 'chunk' ? output.code : output.source);
                }
                for (const file of publicFiles) {
                    revision.update(file).update(readFileSync(resolve(root, 'public', file)));
                }
                const version = revision.digest('hex').slice(0, 16);
                const page = bundle['index.html'];
                if (page?.type !== 'asset' || typeof page.source !== 'string')
                    throw new Error('Arcanum Cube PWA build is missing index.html');
                page.source = page.source.replace(
                    '</head>',
                    `    <meta name="pwa-revision" content="${version}" />\n    </head>`,
                );
                this.emitFile({
                    type: 'asset',
                    fileName: 'pwa-version.json',
                    source: JSON.stringify({ revision: version }),
                });
                this.emitFile({
                    type: 'asset',
                    fileName: 'sw.js',
                    source: [
                        `const __CACHE_REVISION__ = ${JSON.stringify(version)};`,
                        `const __PRECACHE_FILES__ = ${JSON.stringify(precache)};`,
                        `const __ON_DEMAND_FILES__ = ${JSON.stringify(onDemand)};`,
                        worker,
                    ].join('\n'),
                });
            },
        },
    };
}
