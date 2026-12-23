const shader = `
@group(0) @binding(0) var<storage, read> pixels: array<u32>;
@group(0) @binding(1) var<storage, read> previous: array<u32>;
@group(0) @binding(2) var<storage, read_write> output: array<u32>;
@group(0) @binding(3) var<uniform> params: vec4u;
@group(0) @binding(4) var<storage, read> positions: array<u32>;
fn rgb(p: u32) -> vec3i {
  return vec3i(i32(p & 255u), i32((p >> 8u) & 255u), i32((p >> 16u) & 255u));
}
fn delta(a: vec3i, b: u32) -> u32 {
  let v = abs(a - rgb(b));
  return u32(max(v.x, max(v.y, v.z)));
}
@compute @workgroup_size(128)
fn features(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.y) { return; }
  let color = rgb(pixels[i]);
  let r = color.x;
  let g = color.y;
  let b = color.z;
  let high = max(r, max(g, b));
  let span = high - min(r, min(g, b));
  var bucket = 5u;
  if (high < 45 || (high < 150 && span < 28)) { bucket = 0u; }
  else if (span < 34) { bucket = 1u; }
  else if (100*g > 113*r && 100*g > 110*b) { bucket = 2u; }
  else if (100*b > 105*r && 100*b > 103*g) { bucket = 3u; }
  else if (100*r > 120*b && 100*g > 120*b && 100*g > 72*r) { bucket = 4u; }
  var edge = 0u;
  if (i % params.x != 0u) { edge = delta(color, pixels[i-1u]); }
  if (i >= params.x) { edge = max(edge, delta(color, pixels[i-params.x])); }
  var motion = 0u;
  if (params.z != 0u) { motion = delta(color, previous[i]); }
  output[i] = bucket | (edge << 8u) | (motion << 16u);
}
@compute @workgroup_size(64)
fn sample(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < params.w) { output[id.x] = pixels[positions[id.x]]; }
}
`;

export async function createGPU() {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) throw new Error('No WebGPU adapter.');
    const device = await adapter.requestDevice();
    try {
        const module = device.createShaderModule({ code: shader });
        const featuresPipeline = await device.createComputePipelineAsync({
            layout: 'auto',
            compute: { module, entryPoint: 'features' },
        });
        const samplePipeline = await device.createComputePipelineAsync({
            layout: 'auto',
            compute: { module, entryPoint: 'sample' },
        });
        const usage = GPUBufferUsage;
        let buffers:
            | {
                  current: GPUBuffer;
                  previous: GPUBuffer;
                  output: GPUBuffer;
                  read: GPUBuffer;
                  params: GPUBuffer;
                  positions: GPUBuffer;
              }
            | undefined;
        let size = 0;
        let lost = false;
        let closed = false;
        void device.lost.then(() => {
            lost = true;
        });
        const disposeBuffers = () => {
            if (buffers) Object.values(buffers).forEach((buffer) => buffer.destroy());
            buffers = undefined;
        };
        function allocate(bytes: number) {
            if (buffers && size >= bytes) return buffers;
            disposeBuffers();
            size = Math.max(bytes, 3 * 9 * 9 * 4);
            const buffer = (size: number, usage: GPUBufferUsageFlags) => device.createBuffer({ size, usage });
            buffers = {
                current: buffer(size, usage.STORAGE | usage.COPY_DST),
                previous: buffer(size, usage.STORAGE | usage.COPY_DST),
                output: buffer(size, usage.STORAGE | usage.COPY_SRC),
                read: buffer(size, usage.MAP_READ | usage.COPY_DST),
                params: buffer(16, usage.UNIFORM | usage.COPY_DST),
                positions: buffer(3 * 9 * 9 * 4, usage.STORAGE | usage.COPY_DST),
            };
            return buffers;
        }
        async function run(pipeline: GPUComputePipeline, count: number, samples?: Uint32Array<ArrayBuffer>) {
            if (lost || closed || !buffers) throw new Error('WebGPU device or buffers unavailable.');
            const b = buffers;
            const bindings = samples
                ? ([
                      [0, b.current],
                      [2, b.output],
                      [3, b.params],
                      [4, b.positions],
                  ] as const)
                : ([
                      [0, b.current],
                      [1, b.previous],
                      [2, b.output],
                      [3, b.params],
                  ] as const);
            const bindGroup = device.createBindGroup({
                layout: pipeline.getBindGroupLayout(0),
                entries: bindings.map(([binding, buffer]) => ({ binding, resource: { buffer } })),
            });
            const encoder = device.createCommandEncoder();
            const pass = encoder.beginComputePass();
            pass.setPipeline(pipeline);
            pass.setBindGroup(0, bindGroup);
            pass.dispatchWorkgroups(Math.ceil(count / (samples ? 64 : 128)));
            pass.end();
            encoder.copyBufferToBuffer(b.output, 0, b.read, 0, count * 4);
            device.queue.submit([encoder.finish()]);
            await b.read.mapAsync(GPUMapMode.READ, 0, count * 4);
            try {
                return new Uint32Array(b.read.getMappedRange(0, count * 4).slice(0));
            } finally {
                b.read.unmap();
            }
        }
        return {
            get lost() {
                return lost;
            },
            features(rgba: Uint8ClampedArray<ArrayBuffer>, width: number, previous?: Uint8ClampedArray<ArrayBuffer>) {
                if (lost || closed) throw new Error('WebGPU device unavailable.');
                const b = allocate(rgba.byteLength);
                device.queue.writeBuffer(b.current, 0, rgba);
                if (previous) device.queue.writeBuffer(b.previous, 0, previous);
                device.queue.writeBuffer(b.params, 0, new Uint32Array([width, rgba.length / 4, Number(!!previous), 0]));
                return run(featuresPipeline, rgba.length / 4);
            },
            sample(positions: Uint32Array<ArrayBuffer>) {
                if (lost || closed || !buffers) throw new Error('WebGPU device or buffers unavailable.');
                device.queue.writeBuffer(buffers.positions, 0, positions);
                device.queue.writeBuffer(buffers.params, 0, new Uint32Array([0, 0, 0, positions.length]));
                return run(samplePipeline, positions.length, positions);
            },
            dispose() {
                closed = true;
                disposeBuffers();
                device.destroy();
            },
        };
    } catch (error) {
        device.destroy();
        throw error;
    }
}
