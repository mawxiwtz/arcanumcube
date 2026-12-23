import { Color, HalfFloatType, RenderTarget } from 'three';
import type { Camera, Scene } from 'three';
import { MeshBasicNodeMaterial, NeutralToneMapping, NoToneMapping, RenderPipeline } from 'three/webgpu';
import type { NodeMaterial, WebGPURenderer } from 'three/webgpu';
import { max, pass, select, texture, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { GlowPipeline } from './pipeline.js';
import { createGlowMask } from './sources.js';

export function createWebGPUGlow(renderer: WebGPURenderer, scene: Scene, camera: Camera): GlowPipeline {
    const scenePass = pass(scene, camera);
    const mask = new RenderTarget(1, 1, { type: HalfFloatType });
    const sources = createGlowMask(
        () => new MeshBasicNodeMaterial({ toneMapped: false }),
        (material, source) => {
            if ('isNodeMaterial' in source) {
                const node = source as NodeMaterial;
                material.positionNode = node.positionNode;
                material.vertexNode = node.vertexNode;
                material.opacityNode = node.opacityNode;
            }
        },
    );
    const clearColor = Object.assign(new Color(), { a: 0 });
    const base = scenePass.getTextureNode('output');
    const halo = bloom(texture(mask.texture), 0.65, 0.35, 0);
    const pipeline = new RenderPipeline(renderer);
    const haloAlpha = max(halo.r, max(halo.g, halo.b)).clamp(0, 1);
    // Keep surface coverage and let the halo extend onto empty pixels.
    pipeline.outputNode = select(
        base.a.greaterThan(0),
        vec4(base.rgb.add(halo.rgb.mul(base.a)), base.a),
        vec4(halo.rgb, haloAlpha),
    );

    function drawMask() {
        const target = renderer.getRenderTarget();
        const mrt = renderer.getMRT();
        const clearAlpha = renderer.getClearAlpha();
        renderer.getClearColor(clearColor);
        try {
            sources.draw(scene, camera.layers.mask, () => {
                renderer.setRenderTarget(mask);
                renderer.setMRT(null);
                renderer.setClearColor(0, 0);
                renderer.clear();
                renderer.render(scene, camera);
            });
        } finally {
            renderer.setClearColor(clearColor, clearAlpha);
            renderer.setMRT(mrt);
            renderer.setRenderTarget(target);
        }
    }

    return {
        setSize(width, height, pixelRatio) {
            mask.setSize(
                Math.max(1, Math.floor((width * pixelRatio) / 2)),
                Math.max(1, Math.floor((height * pixelRatio) / 2)),
            );
        },
        render() {
            const toneMapping = renderer.toneMapping;
            if (toneMapping === NoToneMapping) renderer.toneMapping = NeutralToneMapping;
            try {
                drawMask();
                pipeline.render();
            } finally {
                renderer.toneMapping = toneMapping;
            }
        },
        dispose() {
            pipeline.dispose();
            halo.dispose();
            mask.dispose();
            sources.dispose();
            scenePass.dispose();
        },
    };
}
