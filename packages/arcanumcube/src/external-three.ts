import { ArcanumCubeObject, createThreeObjectView } from './three-object-view.js';
import type { ThreeCompute } from './three-effect-context.js';
import type { ThreeCubeView } from './cube-view.js';
import type { RendererPlugin } from './plugin.js';

export function externalThree<Id extends string>(
    id: Id,
    compute?: ThreeCompute,
    supplied?: ArcanumCubeObject,
): RendererPlugin<Id, void, ThreeCubeView> {
    return {
        id,
        mode: 'external',
        kind: 'renderer',
        apiVersion: 1,
        supportsAnimation: true,
        capabilities: ['skin', 'geometry', 'animation', 'model', 'morph', 'emissive'],
        modelFormats: ['three', 'mesh'],
        effectTarget: 'three',
        async create(context) {
            const root = supplied ?? new ArcanumCubeObject();
            const renderer = await createThreeObjectView(root, compute).create(context);
            return {
                ...renderer,
                get continuous() {
                    return renderer.continuous;
                },
                dispose() {
                    try {
                        renderer.dispose();
                    } finally {
                        root.removeFromParent();
                    }
                },
            };
        },
    };
}
