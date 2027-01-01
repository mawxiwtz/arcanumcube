import { WebGLRenderer } from 'three';
import type { RendererPlugin } from './plugin.js';
import { createThreeView } from './three-view.js';
import type { ThreeOptions } from './three-options.js';
export type { ThreeOptions } from './three-options.js';

export type WebGLOptions = Partial<ThreeOptions>;

export function webgl({ canvas: supplied, autoRotate }: WebGLOptions = {}): RendererPlugin<
    'three',
    void,
    import('./cube-view.js').ThreeCubeView
> {
    return {
        id: 'three',
        kind: 'renderer',
        mode: 'standalone',
        apiVersion: 1,
        capabilities: ['skin', 'geometry', 'animation', 'model', 'morph', 'emissive'],
        modelFormats: ['three', 'mesh'],
        effectTarget: 'three',
        supportsAnimation: true,
        async create(context) {
            const canvas = context.getCanvas(supplied);
            const backend = new WebGLRenderer({ canvas, alpha: true, antialias: true });
            try {
                return await createThreeView({ canvas, autoRotate }, context, backend);
            } catch (error) {
                backend.dispose();
                throw error;
            }
        },
    };
}
