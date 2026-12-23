import { resolve } from 'node:path';
import { rolldown, RolldownMagicString } from 'rolldown';
import { parseAst } from 'vite';

const core = '@arcanumcube/core';
const host = '@arcanumcube/arcanumcube';
export const isThree = (id) => id === 'three' || id.startsWith('three/');
const umdExports = new Set(['ready']);
const runtime = 'virtual:umd-runtime';

// The intermediate ESM chunk has one set of imports for the entire package.
// Keep dynamic imports lazy and bind static Three.js imports at cube.init().
function deferThree(code, name) {
    const source = new RolldownMagicString(code);
    const loaders = [];
    for (const node of parseAst(code).body) {
        if (node.type !== 'ImportDeclaration' || !isThree(node.source.value)) continue;
        const names = node.specifiers.map((spec) => spec.local.name);
        source.overwrite(node.start, node.end, 'let ' + names.join(', ') + ';');
        const bindings = node.specifiers.map((spec) => {
            if (spec.type === 'ImportNamespaceSpecifier') return spec.local.name + ' = mod';
            return spec.local.name + ' = mod.' + spec.imported.name;
        });
        loaders.push('import(' + JSON.stringify(node.source.value) + ').then(mod => {' + bindings.join(';') + '})');
    }
    if (loaders.length) {
        const from = name === host ? runtime : host;
        source.prepend('import {ready as cdnReady} from ' + JSON.stringify(from) + ';\n');
        source.append('\ncdnReady.register(() => Promise.all([' + loaders.join(',') + ']));');
    }
    if (code.includes('import.meta.url')) {
        // ESM assets are relative to esm/index.js. jsDelivr also serves UMD
        // at a versioned URL without a filename or trailing slash.
        source.replaceAll('import.meta.url', 'cdnModuleUrl');
        source.prepend(`
            const cdnScript = typeof document === 'undefined' ? 'file:///' : document.currentScript?.src || document.baseURI;
            const cdnBase = new URL(cdnScript);
            if (/\\/[^/]+@[^/]+$/.test(cdnBase.pathname)) cdnBase.pathname += '/';
            const cdnModuleUrl = new URL('esm/index.js', cdnBase).href;
        `);
    }
    return { code: source.toString(), map: source.generateMap({ hires: true }) };
}

export async function buildCdn(dir, name) {
    const modules = await rolldown({
        input: resolve(dir, 'esm/index.js'),
        external: (id) => id === core || isThree(id),
    });
    const esm = { format: 'es', codeSplitting: false, sourcemap: true, file: resolve(dir, 'esm/index.min.js') };
    const {
        output: [chunk],
    } = await modules.generate(esm);
    await modules.write({ ...esm, minify: true });
    await modules.close();

    // The scanner re-exports core's FACES. A live getter back into the same
    // global object would overwrite the original and recursively call itself.
    const exported = chunk.exports.filter((key) => {
        if (name === '@arcanumcube/plugin-scanner-simple' && key === 'FACES') return false;
        if (umdExports.has(key)) throw new Error('Duplicate UMD export ' + key + ' in ' + name);
        umdExports.add(key);
        return true;
    });
    const umd = await rolldown({
        input: 'virtual:umd',
        external: (id) => id === core || id === host || isThree(id),
        plugins: [
            {
                name: 'umd-entry',
                resolveId(id) {
                    // Keep the build machine's path out of the virtual entry's source map.
                    if (id === runtime) return resolve('scripts/umd-runtime.js');
                    if (id.startsWith('virtual:')) return id;
                },
                load(id) {
                    if (id === 'virtual:bundle') return { code: chunk.code, map: chunk.map };
                    if (id === 'virtual:umd') {
                        if (name !== host) return 'export {' + exported.join(',') + '} from "virtual:bundle"';
                        return `
                        export * from "virtual:bundle";
                        import { ArcanumCube as Cube } from "virtual:bundle";
                        import { ready } from ${JSON.stringify(runtime)};
                        export { ready };
                        export class ArcanumCube extends Cube {
                            async init() { await ready(); return super.init(); }
                        }
                    `;
                    }
                },
                transform(code, id) {
                    if (id === 'virtual:bundle') return deferThree(code, name);
                },
            },
        ],
    });
    for (const minify of [false, true]) {
        await umd.write({
            format: 'umd',
            name: 'ARCANUMCUBE',
            extend: true,
            exports: 'named',
            file: resolve(dir, minify ? 'index.umd.min.js' : 'index.umd.js'),
            globals: { [core]: 'ARCANUMCUBE', [host]: 'ARCANUMCUBE' },
            codeSplitting: false,
            minify,
            sourcemap: true,
        });
    }
    await umd.close();
}
