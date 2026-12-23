import { phaseOneShader } from './solver.js';
import type { PhaseOneAccelerator, PhaseOneTables } from './solver.js';

export function createGpuAccelerator(): PhaseOneAccelerator {
    let device: GPUDevice | undefined;
    let pipeline: GPUComputePipeline | undefined;
    let lookup: GPUBuffer | undefined;
    let disabled = false;

    async function initialize(tables: PhaseOneTables) {
        const adapter = await navigator.gpu?.requestAdapter();
        if (!adapter) return;
        device = await adapter.requestDevice();
        void device.lost.then(() => {
            disabled = true;
        });
        const arrays = [tables.twist, tables.flip, tables.slice, tables.twistDistance, tables.flipDistance];
        const offsets: number[] = [];
        const words = new Uint32Array(arrays.reduce((length, array) => length + array.length, 0));
        let offset = 0;
        for (const array of arrays) {
            offsets.push(offset);
            words.set(array, offset);
            offset += array.length;
        }
        lookup = device.createBuffer({
            size: words.byteLength,
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        });
        device.queue.writeBuffer(lookup, 0, words);
        pipeline = await device.createComputePipelineAsync({
            layout: 'auto',
            compute: { module: device.createShaderModule({ code: phaseOneShader(offsets) }), entryPoint: 'main' },
        });
    }

    return {
        async filter(tables, candidates, remaining) {
            if (disabled) return undefined;
            const buffers: GPUBuffer[] = [];
            try {
                if (!device) await initialize(tables);
                if (!device || !pipeline || !lookup || disabled) {
                    disabled = true;
                    return undefined;
                }
                const count = candidates.length / 4;
                const buffer = (size: number, usage: number) => {
                    const result = device!.createBuffer({ size, usage });
                    buffers.push(result);
                    return result;
                };
                const input = buffer(candidates.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
                const params = buffer(16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
                const output = buffer(count * 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
                const readback = buffer(count * 4, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
                device.pushErrorScope('validation');
                let validation: Promise<GPUError | null>;
                try {
                    device.queue.writeBuffer(input, 0, new Uint32Array(candidates));
                    device.queue.writeBuffer(params, 0, new Uint32Array([count, remaining, 0, 0]));
                    const encoder = device.createCommandEncoder();
                    const pass = encoder.beginComputePass();
                    pass.setPipeline(pipeline);
                    pass.setBindGroup(
                        0,
                        device.createBindGroup({
                            layout: pipeline.getBindGroupLayout(0),
                            entries: [lookup, input, output, params].map((bound, binding) => ({
                                binding,
                                resource: { buffer: bound },
                            })),
                        }),
                    );
                    pass.dispatchWorkgroups(Math.ceil(count / 64));
                    pass.end();
                    encoder.copyBufferToBuffer(output, 0, readback, 0, count * 4);
                    device.queue.submit([encoder.finish()]);
                } finally {
                    validation = device.popErrorScope();
                }
                if (await validation) throw new Error('WebGPU solver dispatch failed');
                await readback.mapAsync(GPUMapMode.READ);
                return disabled ? undefined : Uint8Array.from(new Uint32Array(readback.getMappedRange()));
            } catch {
                disabled = true;
                device?.destroy();
                return undefined;
            } finally {
                for (const buffer of buffers) buffer.destroy();
            }
        },
    };
}
