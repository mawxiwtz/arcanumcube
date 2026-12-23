import { build } from 'esbuild';
import { performance } from 'node:perf_hooks';
const { outputFiles } = await build({
    stdin: {
        contents:
            "export * from './packages/plugin-scanner-simple/test/scan-fixture.ts';export * from './packages/plugin-scanner-simple/src/scan-vision.ts';export {ArcanumCubeCore} from '@arcanumcube/core';",
        resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
});
const { VisionWorkspace, pixelFeatures, detectFaces, renderScanFrame, scannedScramble, ArcanumCubeCore } = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);
function measure(name, iterations, run) {
    for (let i = 0; i < 10; i++) run(i);
    const timings = [];
    for (let round = 0; round < 5; round++) {
        const start = performance.now();
        for (let i = 0; i < iterations; i++) run(i);
        timings.push((performance.now() - start) / iterations);
    }
    console.log(name, timings.sort((a, b) => a - b)[2].toFixed(4), 'ms/op');
}
const cube = new ArcanumCubeCore();
measure('Core turn', 10000, () => cube.twist('M'));
measure('Snapshot', 1000, () => cube.snapshot());
const frames = Array.from({ length: 12 }, (_, i) =>
    renderScanFrame(i * 0.14 - 0.73, Math.cos(i * 0.07) * 0.66, scannedScramble()),
);
const workspace = new VisionWorkspace();
measure('CPU features + detection', 36, (i) => {
    const { rgba, width, height } = frames[i % frames.length];
    detectFaces(pixelFeatures(rgba, width, undefined, workspace), width, height, workspace);
});
