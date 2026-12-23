import {
    Color,
    HalfFloatType,
    MeshBasicMaterial,
    NeutralToneMapping,
    NoToneMapping,
    Vector2,
    WebGLRenderTarget,
} from 'three';
import type { Camera, Scene, WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { TexturePass } from 'three/addons/postprocessing/TexturePass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { createGlowMask } from './sources.js';
import type { GlowPipeline } from './pipeline.js';

const compositeShader = {
    uniforms: { tDiffuse: { value: null }, maskTexture: { value: null }, glowTexture: { value: null } },
    vertexShader: `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform sampler2D maskTexture;
        uniform sampler2D glowTexture;
        void main() {
            vec4 base = texture2D(tDiffuse, vUv);
            vec3 halo = max(texture2D(glowTexture, vUv).rgb - texture2D(maskTexture, vUv).rgb, vec3(0.0));
            float haloAlpha = clamp(max(halo.r, max(halo.g, halo.b)), 0.0, 1.0);
            // Keep surface coverage and let the halo extend onto empty pixels.
            gl_FragColor = base.a > 0.0
                ? vec4(base.rgb + halo * base.a, base.a)
                : vec4(halo, haloAlpha);
        }
    `,
};

export function createWebGLGlow(renderer: WebGLRenderer, scene: Scene, camera: Camera): GlowPipeline {
    const mask = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
    const bloomComposer = new EffectComposer(renderer);
    bloomComposer.renderToScreen = false;
    const input = new TexturePass(mask.texture);
    const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.65, 0.35, 0);
    bloomComposer.addPass(input);
    bloomComposer.addPass(bloom);
    const composer = new EffectComposer(renderer);
    const base = new RenderPass(scene, camera);
    const composite = new ShaderPass(compositeShader);
    const output = new OutputPass();
    composite.uniforms.maskTexture.value = mask.texture;
    composer.addPass(base);
    composer.addPass(composite);
    composer.addPass(output);

    const sources = createGlowMask(() => new MeshBasicMaterial({ toneMapped: false }));
    const clearColor = new Color();

    function drawMask() {
        const target = renderer.getRenderTarget();
        const clearAlpha = renderer.getClearAlpha();
        renderer.getClearColor(clearColor);
        try {
            sources.draw(scene, camera.layers.mask, () => {
                renderer.setRenderTarget(mask);
                renderer.setClearColor(0, 0);
                renderer.clear();
                renderer.render(scene, camera);
            });
        } finally {
            renderer.setClearColor(clearColor, clearAlpha);
            renderer.setRenderTarget(target);
        }
    }

    return {
        setSize(width, height, pixelRatio) {
            // The glow buffer is half resolution. The base scene remains full resolution.
            mask.setSize(
                Math.max(1, Math.floor((width * pixelRatio) / 2)),
                Math.max(1, Math.floor((height * pixelRatio) / 2)),
            );
            bloomComposer.setPixelRatio(pixelRatio / 2);
            bloomComposer.setSize(width, height);
            composer.setPixelRatio(pixelRatio);
            composer.setSize(width, height);
        },
        render() {
            const toneMapping = renderer.toneMapping;
            if (toneMapping === NoToneMapping) renderer.toneMapping = NeutralToneMapping;
            try {
                drawMask();
                bloomComposer.render();
                composite.uniforms.glowTexture.value = bloomComposer.readBuffer.texture;
                composer.render();
            } finally {
                renderer.toneMapping = toneMapping;
            }
        },
        dispose() {
            mask.dispose();
            input.dispose();
            bloom.dispose();
            bloomComposer.dispose();
            base.dispose();
            composite.dispose();
            output.dispose();
            composer.dispose();
            sources.dispose();
        },
    };
}
