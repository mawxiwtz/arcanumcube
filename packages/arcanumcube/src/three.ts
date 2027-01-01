import { externalThree } from './external-three.js';
import { webgl, type WebGLOptions } from './webgl.js';
export type ThreeRendererOptions = (WebGLOptions & { mode?: 'standalone' }) | { mode: 'external' };
export function threeRenderer(options: ThreeRendererOptions = {}) {
    return options.mode === 'external' ? externalThree('three') : webgl(options);
}
export { createPiecePose } from './three-pose.js';
export { createThreeView } from './three-view.js';
export type { ThreeBackend } from './three-view.js';
export type { ThreeOptions } from './three-options.js';
export type { ThreeCubeModel, ThreeModelFrame, ThreeModelHit, ThreeSurfaceContact } from './three-model.js';
export type { ThreeCompute, ThreeEffectContext } from './three-effect-context.js';
export { loadSurfaceEnvironment, reflectionEnvironmentUrl } from './three-environment.js';
export type { SurfaceEnvironment } from './three-environment.js';
export { defaultModel } from './lazy-default-model.js';
export { toThreeGeometry } from './three-geometry.js';
export { createModelRegistry } from './three-model.js';

export { ArcanumCubeObject } from './three-object-view.js';
export type { CubeView, CubeHit, ThreeCubeView } from './cube-view.js';
