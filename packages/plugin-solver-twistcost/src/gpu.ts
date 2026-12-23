import { activationSize, finalActivation, operations, stickerCount } from './model.js';
import type { Model, Predictor } from './model.js';

const bindings = `
struct Params {
    count: u32, kernel: u32, norm: u32, flags: u32,
}
@group(0) @binding(0) var<storage, read> weights: array<f32>;
@group(0) @binding(1) var<storage, read> source: array<f32>;
@group(0) @binding(2) var<storage, read_write> outputValues: array<f32>;
@group(0) @binding(3) var<storage, read> skip: array<f32>;
@group(0) @binding(4) var<storage, read> stickers: array<u32>;
@group(0) @binding(5) var<uniform> config: Params;

fn normalized(value: f32, channel: u32) -> f32 {
    let base = config.norm + channel;
    return (value - weights[base + 512u]) * weights[base + 768u] * weights[base] + weights[base + 256u];
}

@compute @workgroup_size(64)
fn stem(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x;
    let batch = i / 2304u;
    if (batch >= config.count) { return; }
    let position = i / 256u % 9u;
    let channel = i % 256u;
    var total = 0.0;
    for (var color = 0u; color < 6u; color++) {
        for (var face = 0u; face < 6u; face++) {
            if (stickers[batch * 54u + face * 9u + position] == color) {
                total += weights[config.kernel + (color * 6u + face) * 256u + channel];
            }
        }
    }
    outputValues[i] = total;
}

@compute @workgroup_size(64)
fn normalize(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x;
    if (i >= config.count * 2304u) { return; }
    outputValues[i] = normalized(source[i], i % 256u);
}

var<workgroup> leftTile: array<array<f32, 16>, 16>;
var<workgroup> rightTile: array<array<f32, 16>, 16>;

@compute @workgroup_size(8, 8)
fn convolve(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) local: vec3u) {
    let row = group.y * 16u + local.y * 2u;
    let col = group.x * 16u + local.x * 2u;
    let validRows = config.count * 9u;
    var sums = vec4f(0.0);
    for (var tap = 0u; tap < 9u; tap++) {
        for (var block = 0u; block < 16u; block++) {
            for (var dy = 0u; dy < 2u; dy++) {
                let r = row + dy;
                let y = i32(r % 9u / 3u) + i32(tap / 3u) - 1;
                let x = i32(r % 3u) + i32(tap % 3u) - 1;
                let k = block * 16u + local.y * 2u + dy;
                for (var dx = 0u; dx < 2u; dx++) {
                    let tileCol = local.x * 2u + dx;
                    let tileRow = local.y * 2u + dy;
                    var left = 0.0;
                    if (r < validRows && y >= 0 && y < 3 && x >= 0 && x < 3) {
                        let position = r / 9u * 9u + u32(y * 3 + x);
                        left = source[position * 256u + block * 16u + tileCol];
                    }
                    leftTile[tileRow][tileCol] = left;
                    rightTile[tileRow][tileCol] = weights[config.kernel + (tap * 256u + k) * 256u + col + dx];
                }
            }
            workgroupBarrier();
            for (var k = 0u; k < 16u; k++) {
                let lhs0 = leftTile[local.y * 2u][k];
                let lhs1 = leftTile[local.y * 2u + 1u][k];
                let rhs0 = rightTile[k][local.x * 2u];
                let rhs1 = rightTile[k][local.x * 2u + 1u];
                sums += vec4f(lhs0 * rhs0, lhs0 * rhs1, lhs1 * rhs0, lhs1 * rhs1);
            }
            workgroupBarrier();
        }
    }
    for (var dy = 0u; dy < 2u; dy++) {
        if (row + dy >= validRows) { continue; }
        for (var dx = 0u; dx < 2u; dx++) {
            let i = (row + dy) * 256u + col + dx;
            let value = normalized(sums[dy * 2u + dx], col + dx);
            if (config.flags == 1u) {
                outputValues[i] = max(0.0, value);
            } else {
                outputValues[i] = value + skip[i];
            }
        }
    }
}

var<workgroup> reduction: array<f32, 64>;
@compute @workgroup_size(64)
fn finish(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) local: vec3u) {
    let batch = group.x;
    let lane = local.x;
    var partial = 0.0;
    for (var channel = lane; channel < 256u; channel += 64u) {
        var pooled = 0.0;
        for (var position = 0u; position < 9u; position++) {
            pooled += source[(batch * 9u + position) * 256u + channel];
        }
        partial += (pooled / 9.0) * weights[config.kernel + channel];
    }
    reduction[lane] = partial;
    workgroupBarrier();
    for (var stride = 32u; stride > 0u; stride /= 2u) {
        if (lane < stride) { reduction[lane] += reduction[lane + stride]; }
        workgroupBarrier();
    }
    if (lane == 0u) { outputValues[batch] = max(0.0, reduction[0]); }
}
`;

export async function createGpuPredictor(
    model: Model,
    capacity = 100,
): Promise<{ predict: Predictor; dispose(): void }> {
    const adapter = await globalThis.navigator?.gpu?.requestAdapter();
    if (!adapter) throw new Error('WebGPU is unavailable');
    const device = await adapter.requestDevice();
    let lost = false;
    void device.lost.then(() => {
        lost = true;
    });
    const usage = GPUBufferUsage;
    const storage = usage.STORAGE | usage.COPY_DST;
    const create = (size: number, flags: number) => device.createBuffer({ size, usage: flags });
    try {
        const module = device.createShaderModule({ code: bindings });
        const diagnostics = await module.getCompilationInfo();
        const errors = diagnostics.messages.filter(({ type }) => type === 'error');
        if (errors.length) {
            throw new Error(errors.map(({ lineNum, message }) => `WGSL line ${lineNum}: ${message}`).join('\n'));
        }
        const stages = ['stem', 'normalize', 'convolve', 'finish'] as const;
        const pipelines = new Map(
            await Promise.all(
                stages.map(
                    async (entryPoint) =>
                        [
                            entryPoint,
                            await device.createComputePipelineAsync({
                                layout: 'auto',
                                compute: { module, entryPoint },
                            }),
                        ] as const,
                ),
            ),
        );
        const weights = create(model.words.byteLength, storage);
        device.queue.writeBuffer(weights, 0, model.words);
        const stickers = create(capacity * stickerCount * 4, storage);
        const activations = Array.from({ length: 3 }, () => create(capacity * activationSize * 4, storage));
        const scores = create(capacity * 4, usage.STORAGE | usage.COPY_SRC);
        // Queue writes, dispatches and copies are ordered. Only the mapped buffers must be independent.
        const available = Array.from({ length: 2 }, () => create(capacity * 4, usage.MAP_READ | usage.COPY_DST));
        const upload = new Uint32Array(capacity * stickerCount);
        const passes = [...operations, { kind: 'finish' as const, input: finalActivation, output: 0 }].map((op) => {
            const pipeline = pipelines.get(op.kind)!;
            const config = create(16, usage.UNIFORM | usage.COPY_DST);
            const params = new Uint32Array([
                0,
                op.kind === 'finish' ? model.dense : model.kernels[op.kernel ?? 0],
                op.kind === 'finish' ? 0 : model.normalizations[op.normalization ?? 0],
                op.kind !== 'finish' && op.relu ? 1 : 0,
            ]);
            const bind = (binding: number, buffer: GPUBuffer) => ({ binding, resource: { buffer } });
            const entries = [bind(2, op.kind === 'finish' ? scores : activations[op.output]), bind(5, config)];
            entries.push(bind(0, weights));
            if (op.kind === 'stem') entries.push(bind(4, stickers));
            else entries.push(bind(1, activations[op.input]));
            if (op.kind === 'convolve') entries.push(bind(3, activations[op.residual ?? 1]));
            return {
                kind: op.kind,
                pipeline,
                config,
                params,
                group: device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries }),
            };
        });
        return {
            async predict(states) {
                if (lost) throw new Error('TwistCost WebGPU device was lost');
                const count = states.length / stickerCount;
                if (count === 0) return new Float32Array();
                if (!Number.isInteger(count) || count > capacity) throw new RangeError('Invalid TwistCost GPU batch');
                const readback = available.pop();
                if (!readback) throw new Error('Too many pending TwistCost GPU batches');
                try {
                    device.pushErrorScope('validation');
                    let validation: Promise<GPUError | null>;
                    try {
                        upload.set(states);
                        device.queue.writeBuffer(stickers, 0, upload, 0, states.length);
                        const encoder = device.createCommandEncoder();
                        for (const layer of passes) {
                            if (layer.params[0] !== count) {
                                layer.params[0] = count;
                                device.queue.writeBuffer(layer.config, 0, layer.params);
                            }
                            const pass = encoder.beginComputePass();
                            pass.setPipeline(layer.pipeline);
                            pass.setBindGroup(0, layer.group);
                            if (layer.kind === 'convolve') pass.dispatchWorkgroups(16, Math.ceil((count * 9) / 16));
                            else if (layer.kind === 'finish') pass.dispatchWorkgroups(count);
                            else pass.dispatchWorkgroups(Math.ceil((count * activationSize) / 64));
                            pass.end();
                        }
                        encoder.copyBufferToBuffer(scores, 0, readback, 0, count * 4);
                        device.queue.submit([encoder.finish()]);
                    } finally {
                        validation = device.popErrorScope();
                    }
                    const error = await validation;
                    if (error) throw new Error(error.message);
                    await readback.mapAsync(GPUMapMode.READ, 0, count * 4);
                    try {
                        if (lost) throw new Error('TwistCost WebGPU device was lost');
                        return new Float32Array(readback.getMappedRange(0, count * 4).slice(0));
                    } finally {
                        readback.unmap();
                    }
                } finally {
                    available.push(readback);
                }
            },
            dispose() {
                device.destroy();
            },
        };
    } catch (error) {
        device.destroy();
        throw error;
    }
}
