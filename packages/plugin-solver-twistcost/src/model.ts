import { weightBytes, weightLayout } from './weights-layout.js';

export const channels = 256;
export const activationSize = 9 * channels;
export const stickerCount = 54;
const suffix = (index: number) => (index ? `_${index}` : '');
const offsetOf = (name: keyof typeof weightLayout) => weightLayout[name][0];
const offset = (name: string) => {
    if (!Object.hasOwn(weightLayout, name)) throw new Error(`Missing TwistCost weight: ${name}`);
    return offsetOf(name as keyof typeof weightLayout);
};

export interface Operation {
    readonly kind: 'stem' | 'normalize' | 'convolve';
    readonly kernel?: number;
    readonly normalization?: number;
    readonly input: number;
    readonly output: number;
    readonly residual?: number;
    readonly relu?: boolean;
}

const graph: Operation[] = [{ kind: 'stem', kernel: 0, input: 0, output: 0 }];
let skip = 0;
let branch = 1;
for (let block = 0; block < 4; block++) {
    graph.push(
        { kind: 'normalize', normalization: block * 3, input: skip, output: branch },
        { kind: 'convolve', kernel: block * 2 + 1, normalization: block * 3 + 1, input: branch, output: 2, relu: true },
        {
            kind: 'convolve',
            kernel: block * 2 + 2,
            normalization: block * 3 + 2,
            input: 2,
            output: branch,
            residual: skip,
        },
    );
    [skip, branch] = [branch, skip];
}
export const operations: readonly Operation[] = graph;
export const finalActivation = skip;

export interface Model {
    readonly memory?: WebAssembly.Memory;
    readonly words: Float32Array<ArrayBuffer>;
    readonly kernels: readonly number[];
    readonly normalizations: readonly number[];
    readonly dense: number;
}

export type Predictor = (states: Uint8Array) => Float32Array | Promise<Float32Array>;

export function decodeWeights(data: Uint8Array): Model {
    if (data.length !== weightBytes) throw new Error('Invalid TwistCost weights length');
    // Leave space for CPU activations so SIMD can use the decoded weights without a second copy.
    const pages = Math.ceil(((weightBytes + 3 * activationSize) * 4) / 65536);
    const memory = typeof WebAssembly === 'undefined' ? undefined : new WebAssembly.Memory({ initial: pages });
    const words = memory ? new Float32Array(memory.buffer, 0, weightBytes) : new Float32Array(weightBytes);
    for (const [offset, count, min, scale] of Object.values(weightLayout)) {
        for (let i = offset; i < offset + count; i++) words[i] = data[i] * scale + min;
    }
    return {
        memory,
        words,
        kernels: Array.from({ length: 9 }, (_, i) => offset(`conv2d${suffix(i)}/kernel`)),
        normalizations: Array.from({ length: 12 }, (_, i) => {
            const name = `batch_normalization${suffix(i)}` as const;
            const gamma = offset(`${name}/gamma`);
            const variance = offset(`${name}/moving_variance`);
            if (variance !== gamma + channels * 3) throw new Error('Invalid TwistCost normalization layout');
            for (let channel = 0; channel < channels; channel++) {
                const index = variance + channel;
                words[index] = 1 / Math.sqrt(words[index] + 0.001);
            }
            return gamma;
        }),
        dense: weightLayout['dense/kernel'][0],
    };
}
