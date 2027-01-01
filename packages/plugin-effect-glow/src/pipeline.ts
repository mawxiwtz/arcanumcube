import type { Camera, Scene, WebGLRenderer } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

export interface GlowPipeline {
    render(): void;
    setSize(width: number, height: number, pixelRatio: number): void;
    dispose(): void;
}

export async function createGlowPipeline(
    renderer: WebGLRenderer | WebGPURenderer,
    scene: Scene,
    camera: Camera,
): Promise<GlowPipeline> {
    if (!('isWebGPURenderer' in renderer)) {
        const { createWebGLGlow } = await import('./webgl.js');
        return createWebGLGlow(renderer, scene, camera);
    }
    const { createWebGPUGlow } = await import('./three-webgpu.js');
    return createWebGPUGlow(renderer, scene, camera);
}
