import { activationSize, channels, finalActivation, operations, stickerCount } from './model.js';
import type { Model, Operation, Predictor } from './model.js';

const neighbors = Array.from({ length: 9 }, (_, position) => {
    const row = Math.floor(position / 3);
    const column = position % 3;
    return Array.from({ length: 9 }, (_, tap) => {
        const y = row + Math.floor(tap / 3) - 1;
        const x = column + (tap % 3) - 1;
        return x >= 0 && x < 3 && y >= 0 && y < 3 ? y * 3 + x : -1;
    });
});

// Generated with wat2wasm scripts/convolve.wat -o tap.wasm and base64 < tap.wasm.
const simdKernel =
    'AGFzbQEAAAABBwFgA39/fwACDwEDZW52Bm1lbW9yeQIAAQMCAQAHBwEDdGFwAAAKgQEBfwICfwF7IABBgAhqIQMDQCAAKgIAQwAAAABcBEAgACoCALv9FCEFQQAhBANAIAIgBGogAiAEav1dAwD9XyAFIAEgBGr9XQMA/V/98gH98AH9Xv1bAwAAIARBCGohBCAEQYAISQ0ACwsgAUGACGohASAAQQRqIQAgACADSQ0ACws=';

function createTap(memory?: WebAssembly.Memory) {
    if (!memory || channels !== 256) return;
    try {
        const bytes = Uint8Array.from(atob(simdKernel), (c) => c.charCodeAt(0));
        const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes), { env: { memory } });
        return instance.exports.tap as (source: number, weights: number, target: number) => void;
    } catch {
        // SIMD may be unavailable or WebAssembly compilation blocked by CSP.
        return;
    }
}

export function createCpuPredictor(model: Model, useSimd = true): Predictor {
    const { words } = model;
    const tapKernel = useSimd ? createTap(model.memory) : undefined;
    const activations = Array.from({ length: 3 }, (_, i) =>
        tapKernel
            ? new Float32Array(words.buffer, words.byteLength + i * activationSize * 4, activationSize)
            : new Float32Array(activationSize),
    );
    const pooled = new Float32Array(channels);

    function postprocess(operation: Operation, output: Float32Array) {
        const offset = model.normalizations[operation.normalization!];
        const residual = operation.residual === undefined ? undefined : activations[operation.residual];
        for (let i = 0; i < output.length; i++) {
            const c = offset + (i % channels);
            const value = Math.fround(
                (output[i] - words[c + 2 * channels]) * words[c + 3 * channels] * words[c] + words[c + channels],
            );
            output[i] = operation.relu ? Math.max(0, value) : value + (residual?.[i] ?? 0);
        }
    }

    return (states) => {
        if (states.length % stickerCount) throw new RangeError('Invalid TwistCost CPU batch');
        const scores = new Float32Array(states.length / stickerCount);
        for (let candidate = 0; candidate < scores.length; candidate++) {
            for (const operation of operations) {
                const output = activations[operation.output];
                const input = activations[operation.input];
                if (operation.kind === 'stem') {
                    output.fill(0);
                    const offset = candidate * stickerCount;
                    for (let position = 0; position < 9; position++) {
                        for (let inputChannel = 0; inputChannel < 36; inputChannel++) {
                            const face = inputChannel % 6;
                            if (states[offset + face * 9 + position] !== Math.floor(inputChannel / 6)) continue;
                            const base = model.kernels[0] + inputChannel * channels;
                            for (let c = 0; c < channels; c++) output[position * channels + c] += words[base + c];
                        }
                    }
                    continue;
                }
                if (operation.kind === 'normalize') output.set(input);
                else {
                    output.fill(0);
                    const kernel = model.kernels[operation.kernel!];
                    for (let position = 0; position < 9; position++) {
                        const target = position * channels;
                        for (let tap = 0; tap < 9; tap++) {
                            const source = neighbors[position][tap] * channels;
                            if (source < 0) continue;
                            if (tapKernel) {
                                tapKernel(
                                    input.byteOffset + source * 4,
                                    (kernel + tap * channels * channels) * 4,
                                    output.byteOffset + target * 4,
                                );
                                continue;
                            }
                            for (let c = 0; c < channels; c++) {
                                const value = input[source + c];
                                if (value === 0) continue;
                                const base = kernel + (tap * channels + c) * channels;
                                for (let out = 0; out < channels; out++)
                                    output[target + out] += value * words[base + out];
                            }
                        }
                    }
                }
                postprocess(operation, output);
            }
            const output = activations[finalActivation];
            for (let c = 0; c < channels; c++) {
                let total = 0;
                for (let position = 0; position < 9; position++) total += output[position * channels + c];
                pooled[c] = total / 9;
            }
            let score = 0;
            for (let c = 0; c < channels; c++) score += pooled[c] * words[model.dense + c];
            scores[candidate] = Math.max(0, score);
        }
        return scores;
    };
}
