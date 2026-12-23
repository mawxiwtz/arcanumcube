import type { RendererPlugin } from './plugin.js';
import { createThreeView } from './view.js';

export interface WebGPUOptions {
    canvas?: HTMLCanvasElement;
    autoRotate?: boolean;
    allowWebGLFallback?: boolean;
}

export function webgpu({
    canvas: supplied,
    autoRotate,
    allowWebGLFallback = false,
}: WebGPUOptions = {}): RendererPlugin<'webgpu', void> {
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
            if (!allowWebGLFallback && !globalThis.navigator?.gpu) {
                throw new Error('WebGPU is unavailable in this browser context');
            }
            const { WebGPURenderer } = await import('three/webgpu');
            context.signal.throwIfAborted();
            const backend = new WebGPURenderer({ canvas, alpha: true, antialias: true });
            try {
                await backend.init();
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
                backend.dispose();
                throw error;
            }
        },
    };
}
