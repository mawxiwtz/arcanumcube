import { createTheme, type ClayThemeOptions } from './webgpu.js';
import type { ModelPlugin } from '@arcanumcube/arcanumcube/plugin';
import type { ThreeCubeModel } from '@arcanumcube/arcanumcube/three';
export type { ClayThemeOptions };
export function clayTheme(options: ClayThemeOptions = {}) {
    return createTheme(options, ({ hardness, recoveryMs, grainStrength }) => {
        const model: ModelPlugin<ThreeCubeModel> = {
            kind: 'model',
            id: 'clay',
            apiVersion: 1,
            format: 'three',
            async prepare(context) {
                const { prepareClayModel } = await import('./model.js');
                return prepareClayModel(context, { hardness, recoveryMs, grainStrength });
            },
        };

        return model;
    });
}
