import { FACES, getFaceNormal, type Color, type Vector } from '@arcanumcube/core';
import type { MountedEffect, RendererContext, RenderFrame, Skin } from './plugin.js';
import type { MeshModel } from './model.js';
import { boundsFor, type CubeBounds } from './view.js';
import { add, scale, transform, type CubePose } from './pose.js';
import type { PassOptions } from './webgpu-draw.js';

export interface WebGPUEffectContext {
    readonly signal: AbortSignal;
    readonly pose: CubePose;
    getStickerBounds(pieceId: number, color: Color): CubeBounds | undefined;
    /** Emit a soft additive line in cube coordinates for the current frame. */
    stroke(from: Vector, to: Vector, width: number, color: number, intensity: number): void;
}
declare module './plugin.js' {
    interface EffectTargets {
        webgpu: WebGPUEffectContext;
    }
}

// Camera-facing ribbons and radial halos share a depth-tested additive pass.
// All coordinates are in cube space so they follow the application's world matrix.
const shader = /* wgsl */ `
struct Scene { vp:mat4x4f, world:mat4x4f, eye:vec4f }
struct Light { a:vec4f, b:vec4f, color:vec4f }
struct Vertex {
 @builtin(position) clip:vec4f,
 @location(0) uv:vec2f,
 @location(1) color:vec4f,
}
@group(0) @binding(0) var<uniform> scene:Scene;
@group(0) @binding(1) var<storage,read> lights:array<Light>;
@vertex fn vertex(@builtin(vertex_index) i:u32,@builtin(instance_index) id:u32)->Vertex {
 let l=lights[id];
 let uv=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1))[i];
 let m=scene.world;
 let a=(m*vec4f(l.a.xyz,1)).xyz;
 var b=(m*vec4f(l.b.xyz,1)).xyz;
 var color=l.color;
 let eye=normalize(scene.eye.xyz-a);
 let up=select(vec3f(0,1,0),vec3f(1,0,0),abs(eye.y)>0.98);
 let radius=l.a.w*length(m[0].xyz);
 var offset=vec3f(0.);
 var falloff=vec2f(0.,uv.y);
 if(l.b.w>0.) {
    // Align each halo with its emitting surface to avoid a hard depth cut through its center.
    var normal=eye;
    if(dot(l.b.xyz,l.b.xyz)>0.) {
        normal=normalize((m*vec4f(l.b.xyz,0.)).xyz);
        color.a*=smoothstep(0.,.32,dot(normal,eye));
    }
    let helper=select(up,vec3f(0,0,1),abs(dot(normal,up))>.98);
    let right=normalize(cross(normal,helper));
    offset=right*uv.x+cross(right,normal)*uv.y;
    b=a;
    falloff=uv;
 } else {
    let side=cross(eye,b-a);
    offset=side*inverseSqrt(max(dot(side,side),1e-10))*uv.y;
 }
 let p=mix(a,b,uv.x*.5+.5)+radius*offset;
 return Vertex(scene.vp*vec4f(p,1.),falloff,color);
}
@fragment fn fragment(v:Vertex)->@location(0) vec4f {
 let r=dot(v.uv,v.uv);
 let strength=v.color.a*max(0.,exp(-4.*r)-.01832);
 return vec4f(v.color.rgb*strength,min(strength,1.));
}
`;

export async function createEffects(
    device: GPUDevice,
    options: PassOptions,
    context: RendererContext,
    pose: CubePose,
    skin: Skin,
) {
    const mounted: MountedEffect[] = [];
    const bounds = new Map<number, CubeBounds>();
    let data = new Float32Array(12 * 128);
    let count = 0;
    let pipeline: GPURenderPipeline | undefined,
        uniform: GPUBuffer | undefined,
        buffer: GPUBuffer | undefined,
        bind: GPUBindGroup | undefined;
    function push(a: Vector, b: Vector, width: number, color: number, intensity: number, halo = false) {
        if (count * 12 === data.length) {
            const next = new Float32Array(data.length * 2);
            next.set(data);
            data = next;
        }
        const channels = [16, 8, 0].map((shift) => ((color >> shift) & 255) / 255);
        data.set([...a, width, ...b, Number(halo), ...channels, intensity], count++ * 12);
    }
    const api: WebGPUEffectContext = {
        signal: context.signal,
        pose,
        getStickerBounds: (id, c) => bounds.get(id * 6 + c),
        stroke: push,
    };
    function dispose() {
        buffer?.destroy();
        uniform?.destroy();
        for (const effect of mounted.splice(0)) effect.dispose();
    }
    try {
        for (const effect of context.sceneEffects ?? []) {
            mounted.push(await effect.mount('webgpu', api));
            context.signal.throwIfAborted();
        }
    } catch (error) {
        dispose();
        throw error;
    }
    function init() {
        const module = device.createShaderModule({ code: shader, label: 'Cube light sprites' });
        pipeline = device.createRenderPipeline({
            layout: 'auto',
            vertex: { module, entryPoint: 'vertex' },
            fragment: {
                module,
                entryPoint: 'fragment',
                targets: [
                    {
                        format: options.colorFormat,
                        blend: {
                            color: { srcFactor: 'one', dstFactor: 'one' },
                            alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
                        },
                    },
                ],
            },
            depthStencil: options.depthFormat
                ? {
                      format: options.depthFormat,
                      depthWriteEnabled: false,
                      depthCompare: options.reversedZ ? 'greater-equal' : 'less-equal',
                  }
                : undefined,
            multisample: { count: options.sampleCount ?? 1 },
        });
        uniform = device.createBuffer({ size: 144, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    }
    return {
        dispose,
        build(parts: MeshModel) {
            for (const part of parts)
                if (part.color !== undefined && !part.hiddenFromPicking)
                    bounds.set(part.pieceId * 6 + part.color, boundsFor([part]));
        },
        update(frame: RenderFrame) {
            count = 0;
            for (const [id, surfaces] of frame.appearance?.emission ?? []) {
                for (const [surface, e] of surfaces) {
                    if (!e.bloom || e.intensity <= 0) continue;
                    const box = surface === 'body' ? undefined : api.getStickerBounds(id, surface);
                    if (surface !== 'body' && !box) continue;
                    const center = box ? scale(add(box.min, box.max), 0.54) : ([0, 0, 0] as const);
                    const p = transform(pose.matrix(id), center);
                    const color = surface === 'body' || !e.baseColorMix ? e.color : skin.stickerColors[surface];
                    const normal: Vector =
                        surface === 'body' ? [0, 0, 0] : transform(pose.matrix(id), getFaceNormal(FACES[surface]), 0);
                    push(p, normal, box ? 1.03 : 2.3, color, e.intensity * (box ? 1.65 : 0.35), true);
                }
            }
            for (const effect of mounted) effect.update();
        },
        prepare(scene: Float32Array<ArrayBuffer>) {
            if (!count) return;
            if (!pipeline) init();
            if (!buffer || buffer.size < data.byteLength) {
                buffer?.destroy();
                buffer = device.createBuffer({
                    size: data.byteLength,
                    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
                });
                bind = device.createBindGroup({
                    layout: pipeline!.getBindGroupLayout(0),
                    entries: [
                        { binding: 0, resource: { buffer: uniform! } },
                        { binding: 1, resource: { buffer } },
                    ],
                });
            }
            device.queue.writeBuffer(uniform!, 0, scene, 0, 36);
            device.queue.writeBuffer(buffer, 0, data, 0, count * 12);
        },
        draw(pass: GPURenderPassEncoder) {
            if (!count) return;
            pass.setPipeline(pipeline!);
            pass.setBindGroup(0, bind!);
            pass.draw(6, count);
        },
    };
}
