import { createTheme, type FabricThemeOptions } from './webgpu.js';
import type { ModelPlugin } from '@arcanumcube/arcanumcube/plugin';
import type { ThreeCubeModel } from '@arcanumcube/arcanumcube/three';
export type { FabricThemeOptions };
export function fabricTheme(options: FabricThemeOptions = {}) {
    return createTheme(
        options,
        ({ softness, recoveryMs, puffiness, wrinkleStrength, stitching, stitchColor, weaveStrength }) => {
            const model: ModelPlugin<ThreeCubeModel> = {
                kind: 'model',
                id: 'fabric',
                apiVersion: 1,
                format: 'three',
                async prepare(context) {
                    const { prepareFabricModel } = await import('./model.js');
                    return prepareFabricModel(context, {
                        softness,
                        recoveryMs,
                        puffiness,
                        weaveStrength,
                        stitching,
                        stitchColor,
                        wrinkleStrength,
                    });
                },
            };

            return model;
        },
    );
}
