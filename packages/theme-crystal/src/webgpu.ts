import { FACES, getFaceNormal, type CubeSnapshot } from '@arcanumcube/core';
import { createBoxMesh, createRectangleMesh } from '@arcanumcube/arcanumcube/geometry';
import { defaultMesh } from '@arcanumcube/arcanumcube/model';
import { inverseAffine, transform, multiply } from '@arcanumcube/arcanumcube/pose';
import type { ModelContext } from '@arcanumcube/arcanumcube/plugin';
import { reflectionEnvironmentUrl } from '@arcanumcube/arcanumcube/view';
import type { PassOptions, WebGPUModelBuilder, WebGPUModelDraw } from '@arcanumcube/arcanumcube/webgpu';
import { definition, absorption, defaultColors, type CrystalThemeOptions } from './definition.js';
import { half, bevel, corner, tintHalf } from './shape.js';
import { shader } from './shader.js';
export type { CrystalThemeOptions } from './definition.js';

const wrapper = (depth: boolean) => /* wgsl */ `
struct Scene{
 vp:mat4x4f, world:mat4x4f, eye:vec4f, settings:vec4f,
 grid:vec4f, axis:vec4f, lo:vec4f, hi:vec4f
}
@group(0) @binding(0) var<uniform> scene:Scene;
@group(0) @binding(1) var poses:texture_2d<f32>;
@group(0) @binding(2) var env:texture_2d<f32>;
@group(0) @binding(3) var bg:texture_2d<f32>;
@group(0) @binding(4) var zbuf:texture_depth_2d;
@group(0) @binding(5) var smp:sampler;
struct Vertex { @builtin(position) clip:vec4f, @location(0) point:vec3f }
@vertex fn vertex(@builtin(vertex_index) i:u32)->Vertex{
 let idx=array<u32,36>(0,2,1,1,2,3, 4,5,6,5,7,6, 0,1,4,1,5,4, 2,6,3,3,6,7, 0,4,2,2,4,6, 1,3,5,3,7,5)[i];
 let p=mix(scene.lo.xyz,scene.hi.xyz,vec3f(vec3u(idx,idx>>1u,idx>>2u)&vec3u(1)));
 return Vertex(scene.vp*vec4f(p,1),p);
}
override encode:bool=true;
struct Fragment { @location(0) color:vec4f${depth ? ', @builtin(frag_depth) depth:f32' : ''} }
@fragment fn fragment(v:Vertex)->Fragment {
 let trace=crystalTrace(scene.eye.xyz,v.point-scene.eye.xyz,scene.vp,scene.world,scene.settings,scene.eye.w,scene.grid,scene.axis.xyz,poses,env,bg,zbuf,smp);
 let c=max(trace[0].rgb,vec3f(0.));
 let rgb=select(c*12.92,1.055*pow(c,vec3f(1./2.4))-.055,c>vec3f(.0031308));
 return Fragment(vec4f(select(c,rgb,encode),trace[0].a)${depth ? ',trace[1].x' : ''});
}
`;

async function optics(
    device: GPUDevice,
    options: PassOptions,
    context: ModelContext,
    ior: number,
    density: number,
    clarity: number,
    capture: boolean,
): Promise<WebGPUModelDraw> {
    const { signal, skin } = context;
    const colors = skin?.stickerColors ?? defaultColors;
    const module = device.createShaderModule({
        code: wrapper(!!options.depthFormat) + shader(true, options),
        label: 'Crystal ray tracing',
    });
    const pipeline = await device.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module, entryPoint: 'vertex' },
        fragment: {
            module,
            entryPoint: 'fragment',
            constants: { encode: options.colorFormat.endsWith('-srgb') ? 0 : 1 },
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
        primitive: { cullMode: 'front' },
        multisample: { count: options.sampleCount ?? 1 },
        depthStencil: options.depthFormat
            ? {
                  format: options.depthFormat,
                  depthCompare: options.reversedZ ? 'greater' : 'less',
                  depthWriteEnabled: true,
              }
            : undefined,
    });
    signal.throwIfAborted();
    const data = new Float32Array(27 * 36),
        scene = new Float32Array(56);
    const uniform = device.createBuffer({
        size: scene.byteLength,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const images: GPUTexture[] = [];
    function texture(width: number, height: number, format: GPUTextureFormat, extra = 0) {
        const t = device.createTexture({
            size: [width, height],
            format,
            usage: GPUTextureUsage.TEXTURE_BINDING | extra,
        });
        images.push(t);
        return t;
    }
    function dispose() {
        uniform.destroy();
        for (const t of images) t.destroy();
    }
    try {
        const poses = texture(9, 27, 'rgba32float', GPUTextureUsage.COPY_DST);
        const empty = texture(1, 1, 'rgba8unorm').createView(),
            depth = texture(1, 1, 'depth24plus').createView();
        const url = skin?.body?.envMapUrl;
        let env = empty;
        if (url && url !== reflectionEnvironmentUrl) {
            const response = await fetch(url, { signal });
            if (!response.ok) throw new Error('Could not load Crystal environment ' + url);
            const bitmap = await createImageBitmap(await response.blob());
            try {
                signal.throwIfAborted();
                const image = texture(
                    bitmap.width,
                    bitmap.height,
                    'rgba8unorm-srgb',
                    GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
                );
                device.queue.copyExternalImageToTexture({ source: bitmap, flipY: true }, { texture: image }, [
                    bitmap.width,
                    bitmap.height,
                ]);
                env = image.createView();
            } finally {
                bitmap.close();
            }
        }
        const sampler = device.createSampler({ addressModeU: 'repeat', minFilter: 'linear', magFilter: 'linear' });
        const poseView = poses.createView();
        let bind: GPUBindGroup | undefined,
            lastColor: GPUTextureView | undefined,
            lastDepth: GPUTextureView | undefined;
        let previous: CubeSnapshot | undefined,
            wasAnimating = false;
        return {
            continuous: false,
            dispose,
            build() {},
            update(frame, snapshot, pose) {
                const { turn, reset, effects } = frame;
                const animated = !!(turn || reset || effects.size);
                if (!animated && !wasAnimating && snapshot === previous) return;
                if (!previous) {
                    for (const { id, home, stickers } of snapshot.pieces) {
                        data.set(home, id * 36 + 20);
                        for (const { color } of stickers) {
                            const axis = getFaceNormal(FACES[color]).findIndex((x) => x !== 0);
                            data.set(absorption(colors[color], density), id * 36 + 24 + axis * 4);
                        }
                    }
                }
                previous = snapshot;
                wasAnimating = animated;
                const regular = !reset && !effects.size && pose.pieceSpacing > 1;
                scene.set(
                    [
                        regular ? pose.pieceSpacing : 0,
                        Math.cos(turn?.radians ?? 0),
                        -Math.sin(turn?.radians ?? 0),
                        turn?.layer ?? 2,
                        0,
                        0,
                        0,
                        Number(env === empty),
                    ],
                    40,
                );
                if (turn) scene[44 + turn.axis] = 1;
                scene.fill(Infinity, 48, 51);
                scene.fill(-Infinity, 52, 55);
                for (const {
                    id,
                    position: [x, y, z],
                } of snapshot.pieces) {
                    const base = id * 36,
                        m = pose.matrix(id),
                        inv = inverseAffine(m);
                    data[(13 + x + 3 * y + 9 * z) * 36 + 3] = id;
                    for (let i = 0; i < 3; i++) {
                        const extent = 0.501 * (Math.abs(m[i]) + Math.abs(m[4 + i]) + Math.abs(m[8 + i]));
                        const low = m[12 + i] - extent,
                            high = m[12 + i] + extent;
                        data[base + i] = low;
                        data[base + 4 + i] = high;
                        scene[48 + i] = Math.min(scene[48 + i], low);
                        scene[52 + i] = Math.max(scene[52 + i], high);
                        for (let j = 0; j < 4; j++) data[base + 8 + i * 4 + j] = inv?.[j * 4 + i] ?? 0;
                    }
                }
                device.queue.writeTexture({ texture: poses }, data, { bytesPerRow: 144 }, [9, 27]);
            },
            prepare(values, { camera, background }) {
                const world = values.subarray(16, 32),
                    inv = inverseAffine(world);
                if (!inv) throw new Error('Crystal requires an invertible world matrix');
                const colorView = capture && background ? background.color : empty;
                const depthView = capture && background?.depth ? background.depth : depth;
                scene.set(multiply(camera.viewProjectionMatrix, world));
                scene.set(world, 16);
                scene.set(
                    [
                        ...transform(inv, camera.position),
                        clarity,
                        ior,
                        skin?.body?.envMapIntensity ?? 1,
                        Number(colorView !== empty),
                        Number(depthView === depth),
                    ],
                    32,
                );
                device.queue.writeBuffer(uniform, 0, scene);
                if (!bind || colorView !== lastColor || depthView !== lastDepth) {
                    bind = device.createBindGroup({
                        layout: pipeline.getBindGroupLayout(0),
                        entries: [{ buffer: uniform }, poseView, env, colorView, depthView, sampler].map(
                            (resource, binding) => ({ binding, resource }),
                        ),
                    });
                    lastColor = colorView;
                    lastDepth = depthView;
                }
            },
            draw(pass) {
                pass.setPipeline(pipeline);
                pass.setBindGroup(0, bind!);
                pass.draw(36);
            },
        };
    } catch (error) {
        dispose();
        throw error;
    }
}

export function crystalTheme(options: CrystalThemeOptions = {}) {
    return definition(
        (ior, density, clarity, capture) => ({
            kind: 'model',
            apiVersion: 1,
            id: 'crystal',
            format: 'webgpu',
            prepare(context): WebGPUModelBuilder {
                const box = createBoxMesh({
                    width: 2 * half,
                    height: 2 * half,
                    depth: 2 * half,
                    bevelRadius: bevel,
                    sharedVertices: true,
                });
                const plate = createRectangleMesh({ width: 2 * tintHalf, height: 2 * tintHalf, cornerRadius: corner });
                return {
                    build: defaultMesh({
                        ...context,
                        geometry: {
                            kind: 'geometry',
                            apiVersion: 1,
                            id: 'crystal',
                            piece: () => box,
                            sticker: () => plate,
                        },
                    }),
                    createDraw: (device, pass) => optics(device, pass, context, ior, density, clarity, capture),
                    dispose() {},
                };
            },
        }),
        options,
    );
}
