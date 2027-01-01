import type { WebGPUModelBuilder } from './webgpu.js';
import type { CubePose } from './pose.js';
import type { CubeSnapshot } from '@arcanumcube/core';
import type { MeshTexture } from './model.js';
import type { MeshData } from './geometry.js';
import type { MeshModel, MeshPart } from './model.js';
import type { Skin, RenderFrame } from './plugin.js';
import { reflectionEnvironmentUrl } from './view.js';
import { cubeShader } from './webgpu-shader.js';

export interface PassOptions {
    colorFormat: GPUTextureFormat;
    depthFormat?: GPUTextureFormat;
    sampleCount?: number;
    reversedZ?: boolean;
}
function rgb(color: number) {
    return [16, 8, 0].map((shift) => {
        const x = ((color >> shift) & 255) / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
}
// 11 vec4s per Instance in cubeShader. Offsets below are in floats.
const stride = 44;
export async function createDraw(
    device: GPUDevice,
    options: PassOptions,
    skin: Skin,
    signal: AbortSignal,
    wire?: string,
    modelBuilder?: WebGPUModelBuilder,
    cameraLighting = false,
) {
    const lattice = modelBuilder?.lattice;
    const resources = new Set<GPUBuffer | GPUTexture>();
    const textures = new Map<string, GPUTexture>();
    const own = <T extends GPUBuffer | GPUTexture>(r: T) => {
        resources.add(r);
        return r;
    };
    const dispose = () => {
        for (const r of resources) r.destroy();
        resources.clear();
        textures.clear();
    };
    const buffer = (size: number, usage: number) =>
        own(device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST }));
    const texture = (width: number, height: number, linear = false, mipLevelCount = 1) =>
        own(
            device.createTexture({
                size: [width, height],
                mipLevelCount,
                format: linear ? 'rgba8unorm' : 'rgba8unorm-srgb',
                usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
            }),
        );
    try {
        const white = texture(1, 1);
        device.queue.writeTexture({ texture: white }, new Uint8Array([255, 255, 255, 255]), {}, [1, 1]);
        const urls = new Set([
            skin.bodyTexture,
            ...(skin.stickerTextures ?? []),
            skin.body?.envMapUrl,
            skin.sticker?.envMapUrl,
        ]);
        for (const url of urls) {
            if (!url || url === reflectionEnvironmentUrl || wire) continue;
            const response = await fetch(url, { signal });
            if (!response.ok) throw new Error('Failed to load texture ' + url);
            const bitmap = await createImageBitmap(await response.blob());
            try {
                signal.throwIfAborted();
                const image = texture(bitmap.width, bitmap.height);
                device.queue.copyExternalImageToTexture({ source: bitmap }, { texture: image }, [
                    bitmap.width,
                    bitmap.height,
                ]);
                textures.set(url, image);
            } finally {
                bitmap.close();
            }
        }
        const maps = new Map<MeshTexture, GPUTexture>();
        function upload(map: MeshTexture, linear = false) {
            let image = maps.get(map);
            if (!image) {
                // Average linear colours and surface data before minification.
                const levels = linear || map.linear ? 1 + Math.floor(Math.log2(Math.min(map.width, map.height))) : 1;
                image = texture(map.width, map.height, linear || map.linear, levels);
                let { pixels, width, height } = map;
                for (let level = 0; level < levels; level++) {
                    if (level > 0) {
                        const w = width >> 1,
                            h = height >> 1,
                            small = new Uint8Array(w * h * 4);
                        for (let y = 0; y < h; y++)
                            for (let x = 0; x < w; x++) {
                                const offset = 8 * (y * width + x),
                                    below = offset + 4 * width;
                                for (let k = 0; k < 4; k++)
                                    small[4 * (y * w + x) + k] =
                                        (pixels[offset + k] +
                                            pixels[offset + k + 4] +
                                            pixels[below + k] +
                                            pixels[below + k + 4] +
                                            2) >>
                                        2;
                            }
                        width = w;
                        height = h;
                        pixels = small;
                    }
                    device.queue.writeTexture({ texture: image, mipLevel: level }, pixels, { bytesPerRow: 4 * width }, [
                        width,
                        height,
                    ]);
                }
                maps.set(map, image);
            }
            return image;
        }
        const nodes = lattice ? buffer(lattice.positions.byteLength, GPUBufferUsage.STORAGE) : undefined;
        const scene = buffer((36 + 27 * 16) * 4, GPUBufferUsage.UNIFORM);
        const sampler = device.createSampler({
            addressModeU: 'repeat',
            magFilter: 'linear',
            minFilter: 'linear',
            mipmapFilter: 'linear',
        });
        const module = device.createShaderModule({ code: cubeShader(lattice), label: 'ArcanumCube PBR' });
        const pipeline = await device.createRenderPipelineAsync({
            label: 'ArcanumCube',
            layout: 'auto',
            vertex: {
                module,
                entryPoint: 'vertex',
                buffers: [
                    {
                        arrayStride: 52,
                        attributes: [
                            { shaderLocation: 0, offset: 0, format: 'float32x3' },
                            { shaderLocation: 1, offset: 12, format: 'float32x3' },
                            { shaderLocation: 2, offset: 24, format: 'float32x2' },
                            { shaderLocation: 3, offset: 32, format: 'float32x3' },
                            { shaderLocation: 4, offset: 44, format: 'float32x2' },
                        ],
                    },
                ],
            },
            fragment: {
                module,
                entryPoint: 'fragment',
                constants: {
                    cameraLighting: Number(cameraLighting),
                    encodeSRGB: options.colorFormat.endsWith('-srgb') ? 0 : 1,
                    wire: wire ? 1 : 0,
                },
                targets: [
                    {
                        format: options.colorFormat,
                        blend: {
                            color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
                            alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
                        },
                    },
                ],
            },
            primitive: {
                topology: wire ? 'line-list' : 'triangle-list',
                cullMode: modelBuilder?.doubleSided ? 'none' : 'back',
            },
            depthStencil: options.depthFormat
                ? {
                      format: options.depthFormat,
                      depthCompare: options.reversedZ ? 'greater' : 'less',
                      depthWriteEnabled: true,
                  }
                : undefined,
            multisample: { count: options.sampleCount ?? 1 },
        });
        signal.throwIfAborted();
        const batches: {
            vertices: GPUBuffer;
            indices: GPUBuffer;
            count: number;
            first: number;
            instances: number;
            bind: GPUBindGroup;
        }[] = [];
        const updates: (() => void)[] = [];
        const ordered: MeshPart[] = [];
        let instances: GPUBuffer;
        let data: Float32Array<ArrayBuffer>;
        function build(model: MeshModel) {
            if (!model.length) throw new Error('Empty cube mesh model');
            const groups: { mesh: MeshData; map?: string; env?: string; parts: MeshPart[] }[] = [];
            for (const part of model) {
                if (part.pickOnly) continue;
                const map =
                    part.color === undefined || part.material?.body
                        ? skin.bodyTexture
                        : skin.stickerTextures?.[part.color];
                const env = (part.color === undefined || part.material?.body ? skin.body : skin.sticker)?.envMapUrl;
                let group = groups.find(
                    (g) =>
                        g.mesh === part.mesh &&
                        g.map === map &&
                        g.env === env &&
                        g.parts[0].material === part.material &&
                        g.parts[0].vertexColors === part.vertexColors,
                );
                if (!group) {
                    group = { mesh: part.mesh, map, env, parts: [] };
                    groups.push(group);
                }
                group.parts.push(part);
            }
            data = new Float32Array(model.filter((p) => !p.pickOnly).length * stride);
            instances = buffer(data.byteLength, GPUBufferUsage.STORAGE);
            for (const { mesh, map, env, parts } of groups) {
                const first = ordered.length;
                for (const part of parts) {
                    const i = ordered.length * stride;
                    const finish = part.finish;
                    ordered.push(part);
                    const surface = part.color === undefined || part.material?.body ? skin.body : skin.sticker;
                    const color = wire
                        ? parseInt(wire.slice(1), 16)
                        : (part.material?.tint ??
                          (part.color === undefined || part.material?.body
                              ? skin.bodyColor
                              : skin.stickerColors[part.color]));
                    if (part.visible !== false) data.set(part.localMatrix, i);
                    data.set(
                        [
                            ...rgb(part.vertexColors && !wire ? 0xffffff : color),
                            surface?.opacity ?? 1,
                            surface?.roughness ?? skin.roughness ?? 0.44,
                            surface?.metalness ?? skin.metalness ?? 0,
                            env ? (surface?.envMapIntensity ?? 1) : 0,
                            part.pieceId,
                            0,
                            0,
                            0,
                            env === reflectionEnvironmentUrl ? 1 : 0,
                        ],
                        i + 16,
                    );
                    data.set(
                        [
                            finish?.grain ?? 0,
                            part.material?.alphaTest ?? 0.001,
                            finish?.wrinkle ?? 0,
                            finish?.stitch === undefined ? 0 : 1,
                            ...rgb(finish?.stitch ?? 0),
                            part.material?.bumpScale ?? 0,
                        ],
                        i + 28,
                    );
                    data[i + 43] = part.material?.unlit ?? 0;
                }
                const packed = new Float32Array((mesh.positions.length / 3) * 13);
                const source = parts[0];
                function pack() {
                    for (let i = 0; i < mesh.positions.length / 3; i++) {
                        const xyz = i * 3,
                            dst = i * 13;
                        for (let j = 0; j < 3; j++) {
                            packed[dst + j] = mesh.positions[xyz + j];
                            packed[dst + 3 + j] = mesh.normals[xyz + j];
                            packed[dst + 8 + j] = source.vertexColors?.[xyz + j] ?? 1;
                        }
                        if (mesh.uv) {
                            packed[dst + 6] = mesh.uv[2 * i];
                            packed[dst + 7] = mesh.uv[2 * i + 1];
                            const colorUV = source.material?.albedo && mesh.uv1 ? mesh.uv1 : mesh.uv;
                            packed[dst + 11] = colorUV[2 * i];
                            packed[dst + 12] = colorUV[2 * i + 1];
                        }
                    }
                }
                pack();
                const index = new Uint32Array(mesh.indices.length * (wire ? 2 : 1));
                if (wire) {
                    for (let i = 0; i < mesh.indices.length; i += 3) {
                        const a = mesh.indices[i],
                            b = mesh.indices[i + 1],
                            c = mesh.indices[i + 2];
                        index.set([a, b, b, c, c, a], 2 * i);
                    }
                } else index.set(mesh.indices);
                const vertices = buffer(packed.byteLength, GPUBufferUsage.VERTEX),
                    indices = buffer(index.byteLength, GPUBufferUsage.INDEX);
                device.queue.writeBuffer(vertices, 0, packed);
                device.queue.writeBuffer(indices, 0, index);
                if (source.revision !== undefined) {
                    let uploaded = source.revision;
                    updates.push(() => {
                        if (uploaded === source.revision) return;
                        uploaded = source.revision!;
                        pack();
                        device.queue.writeBuffer(vertices, 0, packed);
                    });
                }
                const mat = parts[0].material;
                const albedo = mat?.albedo && !wire ? upload(mat.albedo) : (textures.get(map ?? '') ?? white);
                const surface = mat?.surface && !wire ? upload(mat.surface, true) : white;
                const bind = device.createBindGroup({
                    layout: pipeline.getBindGroupLayout(0),
                    entries: [
                        { binding: 0, resource: { buffer: scene } },
                        { binding: 1, resource: { buffer: instances } },
                        { binding: 2, resource: sampler },
                        { binding: 3, resource: albedo.createView() },
                        { binding: 5, resource: surface.createView() },
                        ...(nodes ? [{ binding: 6, resource: { buffer: nodes } }] : []),
                        { binding: 4, resource: (textures.get(env ?? '') ?? white).createView() },
                    ],
                });
                batches.push({ vertices, indices, count: index.length, first, instances: parts.length, bind });
            }
            device.queue.writeBuffer(instances, 0, data);
        }
        const dents = new Map<number, { contact: import('./plugin.js').SurfaceContact; time: number }>();
        let emissive = false;
        return {
            build,
            dispose,
            get continuous() {
                return !!lattice || ordered.some((part) => !!part.finish);
            },
            update(frame: RenderFrame, snapshot: CubeSnapshot, pose: CubePose) {
                if (nodes && lattice?.update(snapshot, frame, pose))
                    device.queue.writeBuffer(nodes, 0, lattice.positions);
                const patch = frame.appearance?.emission;
                for (const update of updates) update();
                if (modelBuilder?.update) {
                    for (let j = 0; j < ordered.length; j++) {
                        const part = ordered[j],
                            i = j * stride;
                        if (part.visible === false) data.fill(0, i, i + 16);
                        else data.set(part.localMatrix, i);
                        data[i + 23] = part.pieceId;
                        data[i + 43] = part.material?.unlit ?? 0;
                    }
                }
                if (!patch?.size && !emissive && !frame.contacts?.length && !dents.size) {
                    if (modelBuilder?.update) device.queue.writeBuffer(instances, 0, data);
                    return;
                }
                if (ordered.some((part) => part.finish?.depth))
                    for (const contact of frame.contacts ?? [])
                        dents.set(contact.pieceId, { contact, time: frame.timeMs });
                const expired = new Set<number>();
                emissive = !!patch?.size;
                ordered.forEach(({ pieceId, color, finish }, index) => {
                    const e =
                        ordered[index].material?.body && color !== undefined
                            ? undefined
                            : patch?.get(pieceId)?.get(color ?? 'body');
                    const i = index * stride;
                    const dent = dents.get(pieceId);
                    if (dent) {
                        const elapsed = frame.timeMs - dent.time;
                        const strength =
                            finish && elapsed >= 0
                                ? elapsed === 0
                                    ? 1
                                    : Math.max(0, 1 - elapsed / finish.recoveryMs) ** 3
                                : 0;
                        if (!strength) expired.add(pieceId);
                        data.set(
                            [
                                ...dent.contact.position,
                                strength * (finish?.depth ?? 0) * dent.contact.pressure,
                                ...dent.contact.normal,
                            ],
                            i + 36,
                        );
                    }
                    const mix = e?.baseColorMix ?? 0;
                    data.set(
                        e
                            ? rgb(e.color).map((x, j) => e.intensity * (x * (1 - mix) + data[i + 16 + j] * mix))
                            : [0, 0, 0],
                        i + 24,
                    );
                });
                for (const id of expired) dents.delete(id);
                device.queue.writeBuffer(instances, 0, data);
            },
            prepare(values: Float32Array<ArrayBuffer>) {
                device.queue.writeBuffer(scene, 0, values);
            },
            draw(pass: GPURenderPassEncoder) {
                pass.setPipeline(pipeline);
                for (const batch of batches) {
                    pass.setVertexBuffer(0, batch.vertices);
                    pass.setIndexBuffer(batch.indices, 'uint32');
                    pass.setBindGroup(0, batch.bind);
                    pass.drawIndexed(batch.count, batch.instances, 0, 0, batch.first);
                }
            },
        };
    } catch (error) {
        dispose();
        throw error;
    }
}
