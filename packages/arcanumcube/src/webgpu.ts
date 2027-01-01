import { createEffects } from './webgpu-effects.js';
export type { WebGPUEffectContext } from './webgpu-effects.js';
export type { PassOptions } from './webgpu-draw.js';
import type { CubeSnapshot, Vector } from '@arcanumcube/core';
import type { ModelBuilder, RendererPlugin, RendererContext, RenderFrame } from './plugin.js';
import { defaultSkin } from './default-skin.js';
import { defaultMesh, type MeshModel } from './model.js';
import { CubePose, compose, multiply, axisAngle, axes, product, unit, type Matrix } from './pose.js';
import { createPicker, type CubeView, type Ray } from './view.js';
import { createDraw, type PassOptions } from './webgpu-draw.js';

/** Optional native model hooks. Picking uses the mesh parts even for custom optical passes. */
export interface WebGPUModelBuilder extends ModelBuilder<MeshModel> {
    createDraw?(device: GPUDevice, options: PassOptions): Promise<WebGPUModelDraw>;
    /** Animate existing parts without reallocating the mesh buffers. */
    update?(snapshot: CubeSnapshot, frame: RenderFrame): void;
    readonly continuous?: boolean;
    readonly doubleSided?: boolean;
    lattice?: {
        resolution: number;
        halfSize: number;
        positions: Float32Array<ArrayBuffer>;
        update(snapshot: CubeSnapshot, frame: RenderFrame, pose: CubePose): boolean;
    };
}
export interface WebGPUModelDraw {
    readonly continuous: boolean;
    build(parts: MeshModel): void;
    update(frame: RenderFrame, snapshot: CubeSnapshot, pose: CubePose): void;
    prepare(scene: Float32Array<ArrayBuffer>, options: WebGPUFrameOptions): void;
    draw(pass: GPURenderPassEncoder): void;
    dispose(): void;
}
export interface CameraMatrices {
    readonly viewProjectionMatrix: Matrix;
    readonly position: Vector;
}
export interface WebGPUCamera extends CameraMatrices {
    getRay(x: number, y: number): Ray;
    setViewport?(width: number, height: number): void;
}
export interface WebGPUFrameOptions {
    camera: CameraMatrices;
    worldMatrix?: Matrix;
    /** Sampleable single-sample views of the scene before drawing refractive models. */
    background?: { color: GPUTextureView; depth?: GPUTextureView };
}
export interface WebGPUCubeView extends CubeView {
    readonly device: GPUDevice;
    readonly camera?: WebGPUCamera;
    /** Upload camera and pose data once before encoding the render pass. */
    prepare(options: WebGPUFrameOptions): void;
    draw(pass: GPURenderPassEncoder): void;
}
export interface WebGPUStandaloneOptions extends Partial<PassOptions> {
    mode?: 'standalone';
    device?: GPUDevice;
    canvas?: HTMLCanvasElement;
    camera?: WebGPUCamera;
    autoRotate?: boolean;
    /** Supply a matching background for refraction after canvas resize. The caller owns these views. */
    background?: (device: GPUDevice, canvas: HTMLCanvasElement) => WebGPUFrameOptions['background'];
}
export interface WebGPUExternalOptions extends PassOptions {
    mode: 'external';
    device: GPUDevice;
}
export type WebGPUOptions = WebGPUStandaloneOptions | WebGPUExternalOptions;

function fixedCamera(reversed: boolean): WebGPUCamera {
    const vp = compose();
    const f = 1 / Math.tan((35 * Math.PI) / 360);
    const position: [number, number, number] = [0, 0, 9.8];
    return {
        viewProjectionMatrix: vp,
        position,
        setViewport(width, height) {
            const aspect = width / height;
            const distance = (position[2] = 9.8 / Math.min(1, aspect));
            const near = 0.1,
                far = distance + 100;
            const a = (reversed ? near : -far) / (far - near),
                b = ((reversed ? 1 : -1) * near * far) / (far - near);
            vp.set([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, a, -1, 0, 0, b - a * distance, distance]);
        },
        getRay(x, y) {
            return { origin: position, direction: unit([x / vp[0], y / vp[5], -1]) };
        },
    };
}

function canvasTarget(canvas: HTMLCanvasElement, device: GPUDevice, options: PassOptions, camera: WebGPUCamera) {
    const gpu = canvas.getContext('webgpu');
    if (!gpu) throw new Error('WebGPU canvas context unavailable');
    const sampleCount = options.sampleCount ?? 1;
    let depth: GPUTexture | undefined, msaa: GPUTexture | undefined;
    gpu.configure({ device, format: options.colorFormat, alphaMode: 'premultiplied' });
    return {
        resize() {
            const w = canvas.clientWidth || canvas.width || 1,
                h = canvas.clientHeight || canvas.height || 1;
            const ratio = Math.min(
                canvas.clientWidth ? globalThis.devicePixelRatio || 1 : 1,
                2,
                device.limits.maxTextureDimension2D / Math.max(w, h),
            );
            const width = Math.max(1, Math.round(w * ratio)),
                height = Math.max(1, Math.round(h * ratio));
            if (
                depth &&
                width === canvas.width &&
                height === canvas.height &&
                depth.width === width &&
                depth.height === height
            )
                return;
            canvas.width = width;
            canvas.height = height;
            camera.setViewport?.(w, h);
            depth?.destroy();
            msaa?.destroy();
            const attachment = (format: GPUTextureFormat) =>
                device.createTexture({
                    format,
                    size: [width, height],
                    sampleCount,
                    usage: GPUTextureUsage.RENDER_ATTACHMENT,
                });
            depth = attachment(options.depthFormat!);
            if (sampleCount > 1) msaa = attachment(options.colorFormat);
        },
        render(draw: (pass: GPURenderPassEncoder) => void) {
            const encoder = device.createCommandEncoder();
            const output = gpu.getCurrentTexture().createView();
            const pass = encoder.beginRenderPass({
                colorAttachments: [
                    {
                        view: msaa?.createView() ?? output,
                        resolveTarget: msaa ? output : undefined,
                        loadOp: 'clear',
                        clearValue: [0, 0, 0, 0],
                        storeOp: msaa ? 'discard' : 'store',
                    },
                ],
                depthStencilAttachment: {
                    view: depth!.createView(),
                    depthClearValue: options.reversedZ ? 0 : 1,
                    depthLoadOp: 'clear',
                    depthStoreOp: 'discard',
                },
            });
            draw(pass);
            pass.end();
            device.queue.submit([encoder.finish()]);
        },
        dispose() {
            depth?.destroy();
            msaa?.destroy();
            gpu.unconfigure();
        },
    };
}
async function createRenderer(options: WebGPUOptions, context: RendererContext) {
    const { signal, model, pieceSpacing } = context;
    const standalone = options.mode !== 'external' ? options : undefined;
    const canvas = standalone ? context.getCanvas(standalone.canvas) : undefined;
    const adapter = options.device ? undefined : await globalThis.navigator?.gpu?.requestAdapter();
    signal.throwIfAborted();
    const device = options.device ?? (await adapter?.requestDevice());
    if (!device) throw new Error('WebGPU is unavailable');
    let draw: WebGPUModelDraw | undefined;
    let effects: Awaited<ReturnType<typeof createEffects>> | undefined;
    let target: ReturnType<typeof canvasTarget> | undefined;
    let builder: WebGPUModelBuilder | undefined;
    let resize: ResizeObserver | undefined;
    let disposed = false;
    function dispose() {
        if (disposed) return;
        disposed = true;
        resize?.disconnect();
        target?.dispose();
        draw?.dispose();
        try {
            try {
                effects?.dispose();
            } finally {
                builder?.dispose();
            }
        } finally {
            if (!options.device) device?.destroy();
        }
    }
    try {
        signal.throwIfAborted();
        const loss = await Promise.race([device.lost, Promise.resolve()]);
        if (loss) throw new Error('WebGPU device lost: ' + (loss.message || loss.reason));
        const passOptions: PassOptions =
            options.mode !== 'external'
                ? {
                      colorFormat: options.colorFormat ?? navigator.gpu.getPreferredCanvasFormat(),
                      depthFormat: options.depthFormat ?? 'depth24plus',
                      sampleCount: options.sampleCount ?? 4,
                      reversedZ: options.reversedZ,
                  }
                : options;
        const camera = standalone ? (standalone.camera ?? fixedCamera(!!passOptions.reversedZ)) : undefined;
        if (model && model.format !== 'mesh' && model.format !== 'webgpu')
            throw new Error('Unsupported native model ' + model.format);
        builder = model
            ? ((await model.prepare({
                  ...context,
                  wireframe: context.wireframeColor !== undefined,
              })) as WebGPUModelBuilder)
            : { build: defaultMesh(context), dispose() {} };
        signal.throwIfAborted();
        const skin = context.skin ?? defaultSkin.create();
        const gpu: WebGPUModelDraw = (draw =
            builder.createDraw && !context.wireframeColor
                ? await builder.createDraw(device, passOptions)
                : await createDraw(
                      device,
                      passOptions,
                      skin,
                      signal,
                      context.wireframeColor,
                      builder,
                      !!standalone?.camera,
                  ));
        if (canvas && camera) {
            target = canvasTarget(canvas, device, passOptions, camera);
            resize = new ResizeObserver(() => context.requestRender?.());
            resize.observe(canvas);
        }
        const pose = new CubePose(pieceSpacing);
        const lights = (effects = await createEffects(device, passOptions, context, pose, skin));
        const identityMatrix = compose();
        const world = compose(),
            parent = compose(),
            values = new Float32Array(36 + 27 * 16);
        let picker: ReturnType<typeof createPicker>;
        let snapshot: CubeSnapshot;
        let wasAnimated = false;
        let last: number | undefined,
            angle = Math.PI / 4;
        const view: WebGPUCubeView = {
            device,
            canvas,
            camera,
            pieceSpacing: pose.pieceSpacing,
            pieceMatrices: pose.pieceMatrices,
            getBounds: () => ({ min: [...picker.bounds.min], max: [...picker.bounds.max] }),
            getWorldMatrix(out) {
                out.set(world);
                return out;
            },
            getPieceMatrix: (id, out) => pose.getPieceMatrix(id, out),
            getPieceWorldMatrix(id, out) {
                if (!pose.getPieceMatrix(id, out)) return false;
                out.set(multiply(world, out));
                return true;
            },
            pick: (ray) => picker.pick(ray, world, snapshot),
            prepare(options) {
                const { camera, worldMatrix } = options;
                if (disposed) throw new Error('Cube disposed');
                parent.set(worldMatrix ?? identityMatrix);
                world.set(multiply(parent, pose.cubeMatrix));
                values.set(camera.viewProjectionMatrix);
                values.set(world, 16);
                values.set(camera.position, 32);
                values.set(pose.pieceMatrices, 36);
                gpu.prepare(values, options);
                lights.prepare(values);
            },
            draw(pass) {
                if (disposed) throw new Error('Cube disposed');
                gpu.draw(pass);
                lights.draw(pass);
            },
        };
        return {
            view,
            dispose,
            get continuous() {
                return !!builder?.continuous || gpu.continuous || !!(standalone?.autoRotate || standalone?.camera);
            },
            render(next: CubeSnapshot, frame: RenderFrame) {
                const animated = !!(frame.turn || frame.reset || frame.effects.size || frame.appearance?.cube.length);
                if (next !== snapshot || animated || wasAnimated) pose.update(next, frame);
                wasAnimated = animated;
                if (!snapshot) {
                    const parts = builder!.build(next);
                    gpu.build(parts);
                    lights.build(parts);
                    picker = createPicker(parts, pose);
                }
                snapshot = next;
                if (!target) world.set(multiply(parent, pose.cubeMatrix));
                builder!.update?.(next, frame);
                gpu.update(frame, next, pose);
                lights.update(frame);
                if (target && camera) {
                    target.resize();
                    if (
                        last !== undefined &&
                        standalone?.autoRotate &&
                        !frame.contacts?.length &&
                        frame.turn?.phase !== 'preview'
                    )
                        angle += Math.max(0, frame.timeMs - last) * 0.00035;
                    last = frame.timeMs;
                    const worldMatrix =
                        standalone?.camera && !standalone.autoRotate
                            ? identityMatrix
                            : compose(undefined, product(axisAngle(axes[0], 0.45), axisAngle(axes[1], -angle)));
                    view.prepare({ camera, worldMatrix, background: standalone?.background?.(device, canvas!) });
                    target.render(view.draw);
                }
            },
        };
    } catch (error) {
        dispose();
        throw error;
    }
}
export function webgpuRenderer(options: WebGPUOptions = {}): RendererPlugin<'webgpu', void, WebGPUCubeView> {
    if (options.mode === 'external' && (!options.device || !options.colorFormat))
        throw new Error('External WebGPU requires device and colorFormat');
    return {
        id: 'webgpu',
        kind: 'renderer',
        mode: options.mode ?? 'standalone',
        apiVersion: 1,
        supportsAnimation: true,
        capabilities: ['geometry', 'model', 'skin', 'animation', 'emissive'],
        modelFormats: ['webgpu', 'mesh'],
        effectTarget: 'webgpu',
        create: (context) => createRenderer(options, context),
    };
}
