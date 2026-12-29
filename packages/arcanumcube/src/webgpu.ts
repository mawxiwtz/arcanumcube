import type { WebGPURenderer } from 'three/webgpu';
import type { RendererPlugin } from './plugin.js';
import { createThreeView } from './view.js';

export interface WebGPUOptions {
    canvas?: HTMLCanvasElement;
    /** Borrow the application's device for rendering. The application owns its lifetime and handles device loss. */
    device?: GPUDevice;
    autoRotate?: boolean;
    /** Cannot be combined with an external device. */
    allowWebGLFallback?: boolean;
}

// Three.js assigns device.onuncapturederror during init. Overlapping initializations
// must all restore the host's handler, never one installed by another renderer.
const initializing = new WeakMap<GPUDevice, { handler: GPUDevice['onuncapturederror']; count: number }>();

async function initSharedDevice(renderer: WebGPURenderer, device: GPUDevice) {
    const state = initializing.get(device) ?? { handler: device.onuncapturederror, count: 0 };
    initializing.set(device, state);
    state.count++;
    try {
        await renderer.init();
    } finally {
        if (--state.count === 0) initializing.delete(device);
        device.onuncapturederror = state.handler;
    }
    if (!('device' in renderer.backend) || renderer.backend.device !== device) {
        throw new Error('WebGPU renderer did not use the supplied GPUDevice');
    }
    // A lost device can still accept API calls without producing any output.
    const loss = await Promise.race([device.lost, Promise.resolve()]);
    if (loss) throw new Error(`The supplied GPUDevice was lost: ${loss.message || loss.reason}`);
}

export function webgpu({
    canvas: supplied,
    device,
    autoRotate,
    allowWebGLFallback = false,
}: WebGPUOptions = {}): RendererPlugin<'webgpu', void> {
    if (device && allowWebGLFallback) {
        throw new Error('An external GPUDevice cannot be combined with allowWebGLFallback');
    }
    return {
        id: 'webgpu',
        kind: 'renderer',
        apiVersion: 1,
        capabilities: ['skin', 'geometry', 'animation', 'model', 'morph', 'emissive'],
        modelFormats: ['three'],
        effectTarget: 'three',
        supportsAnimation: true,
        async create(context) {
            const canvas = context.getCanvas(supplied);
            if (!device && !allowWebGLFallback && !globalThis.navigator?.gpu) {
                throw new Error('WebGPU is unavailable in this browser context');
            }
            const { WebGPURenderer } = await import('three/webgpu');
            context.signal.throwIfAborted();
            const backend = new WebGPURenderer({ canvas, device, alpha: true, antialias: true });
            try {
                if (device) await initSharedDevice(backend, device);
                else await backend.init();
                context.signal.throwIfAborted();
                const webgpu = 'isWebGPUBackend' in backend.backend && backend.backend.isWebGPUBackend;
                if (!allowWebGLFallback && !webgpu) {
                    throw new Error('Unable to initialize a WebGPU device');
                }
                return await createThreeView(
                    { canvas, autoRotate },
                    context,
                    backend,
                    webgpu ? backend.compute.bind(backend) : undefined,
                );
            } catch (error) {
                await backend.dispose();
                throw error;
            }
        },
    };
}
