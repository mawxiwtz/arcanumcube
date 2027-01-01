import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { demoPwa } from './scripts/demo-pwa.js';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const aliases = {
    '@arcanumcube/control/webgpu': path('./packages/control/src/webgpu.ts'),
    '@arcanumcube/control/three': path('./packages/control/src/three.ts'),
    '@arcanumcube/arcanumcube/pose': path('./packages/arcanumcube/src/pose.ts'),
    '@arcanumcube/arcanumcube/model': path('./packages/arcanumcube/src/model.ts'),
    '@arcanumcube/arcanumcube/three-webgpu': path('./packages/arcanumcube/src/three-webgpu.ts'),
    '@arcanumcube/control': path('./packages/control/src/index.ts'),

    '@arcanumcube/plugin-solver-twistcost': path('./packages/plugin-solver-twistcost/src/index.ts'),
    '@arcanumcube/theme-real': path('./packages/theme-real/src/index.ts'),
    '@arcanumcube/theme-crystal/webgpu': path('./packages/theme-crystal/src/webgpu.ts'),
    '@arcanumcube/theme-crystal': path('./packages/theme-crystal/src/index.ts'),
    '@arcanumcube/theme-gelatinous-cube/webgpu': path('./packages/theme-gelatinous-cube/src/webgpu.ts'),
    '@arcanumcube/theme-gelatinous-cube': path('./packages/theme-gelatinous-cube/src/index.ts'),
    '@arcanumcube/theme-earth/webgpu': path('./packages/theme-earth/src/webgpu.ts'),
    '@arcanumcube/theme-earth': path('./packages/theme-earth/src/index.ts'),
    '@arcanumcube/theme-artifact/webgpu': path('./packages/theme-artifact/src/webgpu.ts'),
    '@arcanumcube/theme-artifact': path('./packages/theme-artifact/src/index.ts'),
    '@arcanumcube/theme-clay/webgpu': path('./packages/theme-clay/src/webgpu.ts'),
    '@arcanumcube/theme-clay': path('./packages/theme-clay/src/index.ts'),
    '@arcanumcube/theme-fabric/webgpu': path('./packages/theme-fabric/src/webgpu.ts'),
    '@arcanumcube/theme-fabric': path('./packages/theme-fabric/src/index.ts'),
    '@arcanumcube/plugin-piece-float': path('./packages/plugin-piece-float/src/index.ts'),
    '@arcanumcube/plugin-reset-explosion': path('./packages/plugin-reset-explosion/src/index.ts'),
    '@arcanumcube/plugin-effect-glow/webgpu': path('./packages/plugin-effect-glow/src/webgpu.ts'),
    '@arcanumcube/plugin-effect-glow': path('./packages/plugin-effect-glow/src/index.ts'),
    '@arcanumcube/plugin-effect-lightning/webgpu': path('./packages/plugin-effect-lightning/src/webgpu.ts'),
    '@arcanumcube/plugin-effect-lightning': path('./packages/plugin-effect-lightning/src/index.ts'),
    '@arcanumcube/plugin-skin-pastel': path('./packages/plugin-skin-pastel/src/index.ts'),
    '@arcanumcube/plugin-skin-gold': path('./packages/plugin-skin-gold/src/index.ts'),
    '@arcanumcube/arcanumcube/three': path('./packages/arcanumcube/src/three.ts'),

    '@arcanumcube/arcanumcube/webgpu': path('./packages/arcanumcube/src/webgpu.ts'),
    '@arcanumcube/arcanumcube/geometry': path('./packages/arcanumcube/src/geometry.ts'),
    '@arcanumcube/arcanumcube/view': path('./packages/arcanumcube/src/view.ts'),
    '@arcanumcube/plugin-scanner-simple/view': path('./packages/plugin-scanner-simple/src/view.ts'),
    '@arcanumcube/plugin-scanner-simple': path('./packages/plugin-scanner-simple/src/index.ts'),
    '@arcanumcube/arcanumcube/plugin': path('./packages/arcanumcube/src/plugin.ts'),
    '@arcanumcube/arcanumcube': path('./packages/arcanumcube/src/index.ts'),
    '@arcanumcube/plugin-solver-kociemba': path('./packages/plugin-solver-kociemba/src/index.ts'),
    '@arcanumcube/core': path('./packages/core/src/index.ts'),
};

export default defineConfig(({ mode }) => {
    const core = mode === 'core';
    const root = path(core ? './packages/core/demo' : './packages/arcanumcube/demo');
    return {
        root,
        plugins: core ? [] : [demoPwa(root)],
        base: './',
        define: { __SCAN_DEBUG__: JSON.stringify(process.env.ARCANUMCUBE_SCAN_DEBUG === '1') },
        resolve: { alias: aliases },
        worker: {
            format: 'es',
            plugins: () => [
                {
                    name: 'twistcost-worker-module',
                    options(options) {
                        if (String(options.input).endsWith('/src/runtime.ts')) {
                            return { ...options, preserveEntrySignatures: 'strict' };
                        }
                    },
                },
            ],
        },
        build: {
            outDir: path(core ? './dist/demo/core' : './dist/demo/cube'),
            emptyOutDir: true,
            rolldownOptions: {
                output: {
                    codeSplitting: {
                        groups: [
                            { name: 'three-core', test: /three\.core\.js$/ },
                            { name: 'three-webgl', test: /three\.module\.js$/ },
                        ],
                    },
                },
            },
        },
    };
});
