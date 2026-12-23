import type { Camera } from 'three';
import { ArcanumCube as Cube, definePlugin } from './index.js';
import type { ArcanumCubeOptions } from './index.js';
import type { RendererPlugin } from './plugin.js';
import type { ThreeCompute } from './three-effect-context.js';
import { ArcanumCubeObject, createThreeObjectView } from './three-object-view.js';
export { ArcanumCubeObject };
export type { CubeView, CubeHit } from './cube-view.js';

export interface ThreeCubeOptions extends Omit<
    ArcanumCubeOptions,
    'renderer' | 'container' | 'canvasFactory' | 'frameClock'
> {
    readonly compute?: ThreeCompute;
}

export class ArcanumCube extends Cube<RendererPlugin<'three-object', void>> {
    readonly object: ArcanumCubeObject;
    readonly #view: ReturnType<typeof createThreeObjectView>;

    constructor({ compute, ...options }: ThreeCubeOptions = {}) {
        const object = new ArcanumCubeObject();
        const view = createThreeObjectView(object, compute);
        super({
            ...options,
            frameClock: 'external',
            renderer: definePlugin({
                kind: 'renderer',
                apiVersion: 1,
                id: 'three-object',
                supportsAnimation: true,
                capabilities: ['skin', 'geometry', 'animation', 'model', 'morph', 'emissive'],
                modelFormats: ['three'],
                effectTarget: 'three',
                create: view.create,
            }),
        });
        this.object = object;
        this.#view = view;
    }

    override update(timeMs: number, camera?: Camera): void {
        super.update(timeMs);
        if (camera) this.#view.drawEffects(camera);
    }

    override dispose(): void {
        try {
            super.dispose();
        } finally {
            this.object.removeFromParent();
        }
    }
}
