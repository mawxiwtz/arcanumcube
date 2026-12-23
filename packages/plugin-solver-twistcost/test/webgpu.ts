import { createGpuPredictor } from '../src/gpu.js';
import { createCpuPredictor } from '../src/cpu.js';
import { decodeWeights } from '../src/model.js';
import reference from './reference.json';

export async function checkWebGpu(weights: Uint8Array) {
    const model = decodeWeights(weights);
    const gpu = await createGpuPredictor(model, 64);
    const states = Uint8Array.from(reference.fixtures.map(({ colors }) => colors).join(''), Number);
    const cpu = createCpuPredictor(model);
    const cpuStart = performance.now();
    const cpuScores = await cpu(states);
    const cpuMs = performance.now() - cpuStart;
    try {
        if ((await gpu.predict(new Uint8Array())).length) throw new Error('Empty GPU batch produced scores');
        const first = await gpu.predict(states.subarray(0, 54));
        const start = performance.now();
        const scores = await gpu.predict(states);
        const gpuMs = performance.now() - start;
        const [last, parallel] = await Promise.all([
            gpu.predict(states.subarray(states.length - 54)),
            gpu.predict(states),
        ]);
        if (!parallel.every((v, i) => Math.abs(v - scores[i]) < 0.00001))
            throw new Error('Overlapping GPU batches changed scores');
        const maxError = Math.max(...reference.fixtures.map(({ score }, i) => Math.abs(scores[i] - score)));
        const cpuGpuError = Math.max(...scores.map((score, i) => Math.abs(score - cpuScores[i])));
        if (!Number.isFinite(maxError) || maxError > 0.0001 || cpuGpuError > 0.0001) {
            throw new Error(`TwistCost score error: legacy ${maxError}, CPU ${cpuGpuError}`);
        }
        if (Math.abs(first[0] - scores[0]) > 0.00001 || Math.abs(last[0] - scores.at(-1)!) > 0.00001) {
            throw new Error('GPU batch position changed the score');
        }
        return { states: scores.length, maxError, cpuGpuError, cpuMs, gpuMs };
    } finally {
        gpu.dispose();
    }
}
